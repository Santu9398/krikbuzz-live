import type { Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { BallPayload, MatchSnapshot, WsEventMessage } from "@krikbuzz/shared";
import { prisma } from "../config/prisma";
import { INSTANCE_ID, redisCoordinator } from "../config/redis";
import { getBallsSince, getMatchSnapshot } from "../services/snapshotService";
import { logger } from "../utils/logger";

interface ClientState {
  socket: WebSocket;
  matchId: string;
  isAlive: boolean;
  isReplaying: boolean;
  lastSentSeq: number;
  buffer: WsEventMessage[];
}

class MatchWebSocketHub {
  private wss: WebSocketServer | null = null;
  private clientsByMatch = new Map<string, Set<ClientState>>();
  private latestSnapshotByMatch = new Map<string, { seq: number; snapshot: MatchSnapshot }>();
  private inFlightHighWater = new Map<string, Promise<number>>();
  private inFlightReplay = new Map<
    string,
    Promise<{ balls: BallPayload[]; snapshot: MatchSnapshot | null }>
  >();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private redisWired = false;
  private lastSerializeMs = 0;
  private lastBroadcastMs = 0;

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: "/ws" });

    if (!this.redisWired) {
      this.redisWired = true;
      redisCoordinator.onMessage((_channel, raw) => {
        try {
          const parsed = JSON.parse(raw) as WsEventMessage & { originInstanceId?: string };
          if (parsed.originInstanceId === INSTANCE_ID) return;
          const { originInstanceId: _ignored, ...event } = parsed;
          this.deliverToLocalClients(event as WsEventMessage);
        } catch {
          // ignore malformed pub/sub message
        }
      });
    }

    this.wss.on("connection", (socket, req) => {
      const url = new URL(req.url ?? "/ws", "http://localhost");
      const matchId = url.searchParams.get("matchId")?.trim() || "demo";
      const sinceRaw = url.searchParams.get("since");
      const since = sinceRaw !== null && !Number.isNaN(Number(sinceRaw)) ? Number(sinceRaw) : null;

      const client: ClientState = {
        socket,
        matchId,
        isAlive: true,
        isReplaying: since !== null,
        lastSentSeq: since ?? 0,
        buffer: [],
      };

      this.registerClient(client);

      socket.on("pong", () => {
        client.isAlive = true;
      });

      socket.on("message", (data) => {
        try {
          const parsed = JSON.parse(String(data)) as { type?: string };
          if (parsed.type === "ping") {
            this.safeSend(client, { type: "pong" });
          }
        } catch {
          // ignore invalid client control frames
        }
      });

      socket.on("close", () => {
        this.unregisterClient(client);
      });

      socket.on("error", () => {
        this.unregisterClient(client);
      });

      if (since !== null) {
        void this.replayMissingEvents(client, since);
      }
    });

    this.heartbeatTimer = setInterval(() => {
      for (const clients of this.clientsByMatch.values()) {
        for (const client of clients) {
          if (!client.isAlive) {
            client.socket.terminate();
            this.unregisterClient(client);
            continue;
          }
          client.isAlive = false;
          if (client.socket.readyState === WebSocket.OPEN) {
            client.socket.ping();
          }
        }
      }
    }, 25_000);
  }

  private registerClient(client: ClientState): void {
    let set = this.clientsByMatch.get(client.matchId);
    if (!set) {
      set = new Set();
      this.clientsByMatch.set(client.matchId, set);
    }
    set.add(client);
  }

  private unregisterClient(client: ClientState): void {
    const set = this.clientsByMatch.get(client.matchId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      this.clientsByMatch.delete(client.matchId);
    }
  }

  private safeSendRaw(client: ClientState, serialized: string): void {
    if (client.socket.readyState !== WebSocket.OPEN) return;
    if (client.socket.bufferedAmount > 2 * 1024 * 1024) {
      logger.warn("WebSocket client backpressure threshold exceeded; dropping frame", {
        matchId: client.matchId,
        bufferedAmount: client.socket.bufferedAmount,
      });
      return;
    }
    client.socket.send(serialized);
  }

  private safeSend(client: ClientState, payload: unknown): void {
    this.safeSendRaw(client, JSON.stringify(payload));
  }

  private async getHighWaterSeq(matchId: string): Promise<number> {
    const cached = this.latestSnapshotByMatch.get(matchId);
    if (cached) return cached.seq;

    const existing = this.inFlightHighWater.get(matchId);
    if (existing) return existing;

    const promise = prisma.match
      .findUnique({
        where: { id: matchId },
        select: { currentSeq: true },
      })
      .then((m) => m?.currentSeq ?? 0)
      .finally(() => {
        this.inFlightHighWater.delete(matchId);
      });

    this.inFlightHighWater.set(matchId, promise);
    return promise;
  }

  private async fetchReplayBatch(
    matchId: string,
    since: number
  ): Promise<{ balls: BallPayload[]; snapshot: MatchSnapshot | null }> {
    const cacheKey = `${matchId}:${since}`;
    const existing = this.inFlightReplay.get(cacheKey);
    if (existing) return existing;

    const promise = (async () => {
      const balls = await getBallsSince(matchId, since, 500);
      const cachedSnap = this.latestSnapshotByMatch.get(matchId)?.snapshot ?? null;
      const snapshot = cachedSnap ?? (await getMatchSnapshot(matchId));
      return { balls, snapshot };
    })().finally(() => {
      this.inFlightReplay.delete(cacheKey);
    });

    this.inFlightReplay.set(cacheKey, promise);
    return promise;
  }

  private async replayMissingEvents(client: ClientState, since: number): Promise<void> {
    try {
      const highWaterSeq = await this.getHighWaterSeq(client.matchId);

      let replayedCount = 0;
      if (highWaterSeq > since) {
        const { balls: missingBalls, snapshot } = await this.fetchReplayBatch(
          client.matchId,
          since
        );
        if (snapshot) {
          for (let i = 0; i < missingBalls.length; i++) {
            const ball = missingBalls[i];
            if (client.socket.readyState !== WebSocket.OPEN) return;
            if (ball.seq <= client.lastSentSeq) continue;
            const isLast = i === missingBalls.length - 1;
            this.safeSend(client, {
              type: "ball",
              seq: ball.seq,
              matchId: client.matchId,
              ball,
              ...(isLast ? { snapshot } : {}),
            });
            client.lastSentSeq = ball.seq;
            replayedCount += 1;
          }
        }
      }

      // Drain buffered live events in order without duplicates
      const bufferedBalls = client.buffer
        .filter((e): e is Extract<WsEventMessage, { type: "ball" }> => e.type === "ball")
        .sort((a, b) => a.seq - b.seq);
      const otherBuffered = client.buffer.filter((e) => e.type !== "ball");

      for (const ballEvent of bufferedBalls) {
        if (ballEvent.seq <= client.lastSentSeq) continue;
        this.safeSend(client, ballEvent);
        client.lastSentSeq = ballEvent.seq;
      }

      for (const event of otherBuffered) {
        this.safeSend(client, event);
      }

      client.buffer = [];
      client.isReplaying = false;

      this.safeSend(client, {
        type: "replay_complete",
        matchId: client.matchId,
        since,
        replayedCount,
        highWaterSeq: Math.max(highWaterSeq, client.lastSentSeq),
      });
    } catch (err) {
      logger.error("WebSocket replay failed", {
        matchId: client.matchId,
        since,
        error: err instanceof Error ? err.message : String(err),
      });
      client.buffer = [];
      client.isReplaying = false;
    }
  }

  private deliverToLocalClients(event: WsEventMessage): void {
    if ((event.type === "ball" || event.type === "match_start") && event.snapshot) {
      this.latestSnapshotByMatch.set(event.matchId, {
        seq: event.snapshot.currentSeq,
        snapshot: event.snapshot,
      });
    }

    const clients = this.clientsByMatch.get(event.matchId);
    if (!clients || clients.size === 0) return;

    // Serialize once for all live subscribers to minimize CPU overhead at scale
    const tSer0 = performance.now();
    const serialized = JSON.stringify(event);
    const tSer1 = performance.now();
    this.lastSerializeMs = Number((tSer1 - tSer0).toFixed(3));

    const tSend0 = performance.now();
    for (const client of clients) {
      if (client.socket.readyState !== WebSocket.OPEN) continue;

      if (client.isReplaying) {
        if (client.buffer.length < 200) {
          client.buffer.push(event);
        }
        continue;
      }

      if (event.type === "ball") {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }

      this.safeSendRaw(client, serialized);
    }
    this.lastBroadcastMs = Number((performance.now() - tSend0).toFixed(3));
  }

  async broadcast(event: WsEventMessage): Promise<void> {
    this.deliverToLocalClients(event);
    await redisCoordinator.publish(event as unknown as Record<string, unknown>);
  }

  getCachedSnapshot(matchId: string): MatchSnapshot | null {
    return this.latestSnapshotByMatch.get(matchId)?.snapshot ?? null;
  }

  updateCachedSnapshot(matchId: string, snapshot: MatchSnapshot): void {
    const prev = this.latestSnapshotByMatch.get(matchId);
    if (!prev || snapshot.currentSeq >= prev.seq) {
      this.latestSnapshotByMatch.set(matchId, {
        seq: snapshot.currentSeq,
        snapshot,
      });
    }
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) {
      return this.clientsByMatch.get(matchId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.clientsByMatch.values()) {
      total += set.size;
    }
    return total;
  }

  getBroadcastMetrics(): { lastSerializeMs: number; lastBroadcastMs: number } {
    return {
      lastSerializeMs: this.lastSerializeMs,
      lastBroadcastMs: this.lastBroadcastMs,
    };
  }

  async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.wss) {
      await new Promise<void>((resolve) => {
        this.wss?.close(() => resolve());
      });
      this.wss = null;
    }
    this.clientsByMatch.clear();
  }
}

export const wsHub = new MatchWebSocketHub();
