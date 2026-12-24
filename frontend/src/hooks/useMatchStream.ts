import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import type {
  BallPayload,
  ChatMessagePayload,
  CommentaryPayload,
  LeaderboardEntry,
  MatchSnapshot,
} from "../types";
import { useToast } from "../context/ToastContext";

export type ConnectionStatus = "live" | "reconnecting" | "offline";

const SNAPSHOT_CACHE_PREFIX = "krikbuzz:offlineSnapshot:";
const LAST_SEQ_PREFIX = "krikbuzz:lastSeq:";
const UPDATED_AT_PREFIX = "krikbuzz:lastUpdated:";

export function useMatchStream(matchId = "demo") {
  const { pushToast } = useToast();
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(() => {
    try {
      const cached = localStorage.getItem(`${SNAPSHOT_CACHE_PREFIX}${matchId}`);
      return cached ? (JSON.parse(cached) as MatchSnapshot) : null;
    } catch {
      return null;
    }
  });
  const [balls, setBalls] = useState<BallPayload[]>([]);
  const [commentary, setCommentary] = useState<CommentaryPayload[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessagePayload[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [currentUserRank, setCurrentUserRank] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "reconnecting"
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(() =>
    localStorage.getItem(`${UPDATED_AT_PREFIX}${matchId}`)
  );

  const lastSeqRef = useRef<number>(
    Number(localStorage.getItem(`${LAST_SEQ_PREFIX}${matchId}`) ?? "0") || 0
  );
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  const persistSnapshot = useCallback(
    (snap: MatchSnapshot) => {
      try {
        localStorage.setItem(`${SNAPSHOT_CACHE_PREFIX}${matchId}`, JSON.stringify(snap));
        const nowIso = new Date().toISOString();
        localStorage.setItem(`${UPDATED_AT_PREFIX}${matchId}`, nowIso);
        setLastUpdatedAt(nowIso);
      } catch {
        // ignore storage quota errors
      }
    },
    [matchId]
  );

  const loadInitial = useCallback(async () => {
    try {
      setError(null);
      const matchRes = await api.getMatch(matchId);
      if (!mountedRef.current) return;

      setSnapshot(matchRes.match);
      setBalls(matchRes.match.recentBalls);
      const highSeq = matchRes.match.currentSeq;
      lastSeqRef.current = highSeq;
      localStorage.setItem(`${LAST_SEQ_PREFIX}${matchId}`, String(highSeq));
      persistSnapshot(matchRes.match);
      setLoading(false);

      // Load secondary feeds independently so initial scoreboard renders immediately
      void Promise.allSettled([
        api.getCommentary(matchId).then((r) => {
          if (mountedRef.current) setCommentary(r.commentary);
        }),
        api.getChat(matchId).then((r) => {
          if (mountedRef.current) setChatMessages(r.messages);
        }),
        api.getLeaderboard(matchId).then((r) => {
          if (mountedRef.current) {
            setLeaderboard(r.leaderboard);
            setCurrentUserRank(r.currentUserRank);
          }
        }),
      ]);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load live match data");
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [matchId, persistSnapshot]);

  const connectWebSocket = useCallback(() => {
    if (!mountedRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setConnectionStatus("offline");
      return;
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const since = lastSeqRef.current;
    const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(
      matchId
    )}&since=${since}`;

    setConnectionStatus("reconnecting");
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttemptRef.current = 0;
      setConnectionStatus("live");
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (msg.type === "ball") {
          const ball = msg.ball as BallPayload;
          const snap = msg.snapshot as MatchSnapshot | undefined;
          if (ball.seq <= lastSeqRef.current) {
            return;
          }
          lastSeqRef.current = ball.seq;
          localStorage.setItem(`${LAST_SEQ_PREFIX}${matchId}`, String(ball.seq));
          if (snap) {
            setSnapshot(snap);
            persistSnapshot(snap);
          }
          setBalls((prev) => {
            if (prev.some((b) => b.seq === ball.seq)) return prev;
            return [...prev, ball].slice(-40);
          });
        } else if (msg.type === "commentary") {
          const comm = msg.commentary as CommentaryPayload;
          setCommentary((prev) => {
            const exists = prev.some((c) => c.seq === comm.seq);
            if (exists) {
              return prev.map((c) => (c.seq === comm.seq ? comm : c));
            }
            return [comm, ...prev].slice(0, 50);
          });
          setBalls((prev) =>
            prev.map((b) => (b.seq === comm.seq ? { ...b, commentary: comm } : b))
          );
        } else if (msg.type === "chat") {
          const chat = msg.message as ChatMessagePayload;
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === chat.id)) return prev;
            return [...prev, chat].slice(-80);
          });
        } else if (msg.type === "leaderboard") {
          const entries = msg.entries as LeaderboardEntry[];
          setLeaderboard(entries);
        } else if (msg.type === "prediction_result") {
          const overNum = msg.overNumber as number;
          const runs = msg.actualOverRuns as number;
          const bucket = msg.actualBucket as string;
          pushToast(`Over ${overNum} scored ${runs} runs (${bucket}) — leaderboard updated!`, "info");
        } else if (msg.type === "match_end") {
          const resultText = msg.resultText as string;
          pushToast(`Match Complete: ${resultText}`, "success");
        } else if (msg.type === "match_start") {
          const snap = msg.snapshot as MatchSnapshot;
          setSnapshot(snap);
          persistSnapshot(snap);
          setBalls(snap.recentBalls);
          pushToast(`New match cycle #${snap.cycleNumber} underway!`, "info");
        }
      } catch {
        // ignore malformed websocket event
      }
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setConnectionStatus("offline");
        return;
      }
      setConnectionStatus("reconnecting");
      const attempt = reconnectAttemptRef.current;
      reconnectAttemptRef.current = Math.min(attempt + 1, 5);
      const delayMs = Math.min(1000 * 2 ** attempt, 15_000);
      reconnectTimerRef.current = window.setTimeout(() => {
        connectWebSocket();
      }, delayMs);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [matchId, persistSnapshot, pushToast]);

  useEffect(() => {
    mountedRef.current = true;
    void loadInitial().then(() => {
      connectWebSocket();
    });

    const handleOnline = () => {
      setConnectionStatus("reconnecting");
      void loadInitial().then(() => connectWebSocket());
      pushToast("Back online — syncing missed deliveries", "success");
    };

    const handleOffline = () => {
      setConnectionStatus("offline");
      pushToast("You are offline — showing last cached scorecard", "info");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      mountedRef.current = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [loadInitial, connectWebSocket, pushToast]);

  return {
    snapshot,
    balls,
    commentary,
    chatMessages,
    leaderboard,
    currentUserRank,
    loading,
    error,
    connectionStatus,
    lastUpdatedAt,
    reload: loadInitial,
  };
}
