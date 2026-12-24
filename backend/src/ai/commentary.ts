import type { BallPayload, CommentaryPayload } from "@krikbuzz/shared";
import { prisma } from "../config/prisma";
import { logger } from "../utils/logger";
import { getLLMProvider, recordAiMetric } from "./provider";

export function buildDeterministicCommentary(ball: BallPayload): string {
  const overBall = `${ball.overNumber - 1}.${ball.ballInOver}`;
  const score = `${ball.scoreRunsAfter}/${ball.scoreWicketsAfter}`;

  if (ball.isWicket) {
    return `${overBall}: WICKET! ${ball.bowlerName} removes ${ball.batterName} (${ball.wicketType ?? "out"}), score now ${score}.`;
  }
  if (ball.extraType === "WIDE") {
    return `${overBall}: Wide ball from ${ball.bowlerName}, ${ball.extras} extra added; score moves to ${score}.`;
  }
  if (ball.extraType === "NO_BALL") {
    return `${overBall}: No-ball by ${ball.bowlerName}! ${ball.batterName} picks up ${ball.totalRuns} total run(s), free hit next; ${score}.`;
  }
  if (ball.isBoundarySix) {
    return `${overBall}: SIX! ${ball.batterName} launches ${ball.bowlerName} over the ropes! Score ${score}.`;
  }
  if (ball.isBoundaryFour) {
    return `${overBall}: FOUR! ${ball.batterName} finds the gap off ${ball.bowlerName}. Score ${score}.`;
  }
  if (ball.runsOffBat === 0) {
    return `${overBall}: Dot ball, tight line from ${ball.bowlerName} to ${ball.batterName}. Score remains ${score}.`;
  }
  return `${overBall}: ${ball.batterName} works ${ball.bowlerName} for ${ball.runsOffBat} run${
    ball.runsOffBat > 1 ? "s" : ""
  }; score is ${score}.`;
}

export function validateCommentaryLine(text: string, ball: BallPayload): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 12 || trimmed.length > 240) return false;
  if (/```|http|as an ai|cannot/i.test(trimmed)) return false;

  const allowedNumbers = new Set([
    ball.overNumber,
    ball.overNumber - 1,
    ball.ballInOver,
    ball.runsOffBat,
    ball.extras,
    ball.totalRuns,
    ball.scoreRunsAfter,
    ball.scoreWicketsAfter,
    4,
    6,
  ]);
  const numbers = trimmed.match(/\d+/g) ?? [];
  for (const raw of numbers) {
    const num = Number(raw);
    if (!allowedNumbers.has(num)) {
      return false;
    }
  }
  return true;
}

type CommentaryBroadcastFn = (commentary: CommentaryPayload) => Promise<void> | void;

class CommentaryQueue {
  private readonly maxQueueSize = 40;
  private readonly batchSize = 5;
  private readonly maxBatchWaitMs = 10_000;
  private readonly minAiBatchIntervalMs = 8_500; // ~6 RPM max -> matches 5-ball batches cleanly on free-tier quota
  private readonly queue: BallPayload[] = [];
  private readonly pendingBallIds = new Set<string>();
  private flushTimer: NodeJS.Timeout | null = null;
  private processing = false;
  private lastAiBatchAt = 0;
  private onComplete?: CommentaryBroadcastFn;

  setBroadcaster(fn: CommentaryBroadcastFn): void {
    this.onComplete = fn;
  }

  enqueue(ball: BallPayload): void {
    if (this.pendingBallIds.has(ball.id)) return;
    if (this.queue.length >= this.maxQueueSize) {
      const dropped = this.queue.shift();
      if (dropped) {
        this.pendingBallIds.delete(dropped.id);
      }
    }
    this.pendingBallIds.add(ball.id);
    this.queue.push(ball);

    if (this.queue.length >= this.batchSize) {
      if (this.flushTimer) {
        clearTimeout(this.flushTimer);
        this.flushTimer = null;
      }
      void this.drain();
      return;
    }

    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        void this.drain();
      }, this.maxBatchWaitMs);
    }
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.queue.length > 0) {
        const batch = this.queue.splice(0, this.batchSize);
        try {
          await this.processBatch(batch);
        } catch (err) {
          logger.warn("Commentary batch processing failed", {
            count: batch.length,
            error: err instanceof Error ? err.message : String(err),
          });
        } finally {
          for (const b of batch) {
            this.pendingBallIds.delete(b.id);
          }
        }
      }
    } finally {
      this.processing = false;
    }
  }

  async processBall(ball: BallPayload): Promise<CommentaryPayload> {
    const results = await this.processBatch([ball]);
    return results[0];
  }

  async processBatch(batch: BallPayload[]): Promise<CommentaryPayload[]> {
    if (batch.length === 0) return [];
    const provider = getLLMProvider();
    const now = Date.now();
    const aiLinesBySeq = new Map<number, { text: string; provider: string; model: string }>();

    const withinQuotaInterval = now - this.lastAiBatchAt >= this.minAiBatchIntervalMs;

    if (provider.isConfigured() && (withinQuotaInterval || batch.length === 1)) {
      this.lastAiBatchAt = now;
      const factsList = batch.map((ball) => ({
        seq: ball.seq,
        over: `${ball.overNumber - 1}.${ball.ballInOver}`,
        bowler: ball.bowlerName,
        batter: ball.batterName,
        outcome: ball.outcomeLabel,
        runsOffBat: ball.runsOffBat,
        extras: ball.extras,
        extraType: ball.extraType,
        wicket: ball.isWicket ? ball.wicketType || "out" : null,
        scoreAfter: `${ball.scoreRunsAfter}/${ball.scoreWicketsAfter}`,
      }));

      const prompt = `Write ONE vivid cricket commentary sentence (max 24 words) for EACH delivery below using ONLY its verified facts. Do NOT invent player stats, career milestones, or unprovided numbers.
Return STRICT JSON: {"items":[{"seq":<number>,"text":"<sentence>"}]}
Deliveries: ${JSON.stringify(factsList)}`;

      const aiRes = await provider.generateText(prompt, {
        temperature: 0.35,
        maxOutputTokens: Math.min(480, batch.length * 80),
        timeoutMs: 7000,
        purpose: "commentary",
      });

      if (aiRes?.text) {
        const jsonMatch = aiRes.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const parsed = JSON.parse(jsonMatch[0]) as {
              items?: Array<{ seq?: number; text?: string }>;
            };
            if (Array.isArray(parsed.items)) {
              for (const item of parsed.items) {
                if (typeof item.seq !== "number" || typeof item.text !== "string") continue;
                const ball = batch.find((b) => b.seq === item.seq);
                const clean = item.text.replace(/\s+/g, " ").trim();
                if (ball && validateCommentaryLine(clean, ball)) {
                  aiLinesBySeq.set(ball.seq, {
                    text: clean,
                    provider: aiRes.provider,
                    model: aiRes.model,
                  });
                }
              }
              if (aiLinesBySeq.size > 0) {
                recordAiMetric("commentaryAiBatches", 1);
              }
            }
          } catch {
            // Fall through cleanly to deterministic fallback for any unparsed entries
          }
        }
      }
    }

    const payloads: CommentaryPayload[] = [];

    for (const ball of batch) {
      const aiLine = aiLinesBySeq.get(ball.seq);
      const text = aiLine ? aiLine.text : buildDeterministicCommentary(ball);
      const source: "ai" | "fallback" = aiLine ? "ai" : "fallback";
      const providerName = aiLine ? aiLine.provider : "deterministic";
      const modelName = aiLine ? aiLine.model : null;

      if (source === "ai") {
        recordAiMetric("commentaryAiLines", 1);
      } else {
        recordAiMetric("commentaryFallbackLines", 1);
      }

      const saved = await prisma.commentary.upsert({
        where: { ballId: ball.id },
        update: { text, source, provider: providerName, model: modelName },
        create: {
          matchId: ball.matchId,
          cycleId: ball.cycleId,
          ballId: ball.id,
          seq: ball.seq,
          text,
          source,
          provider: providerName,
          model: modelName,
        },
      });

      const payload: CommentaryPayload = {
        id: saved.id,
        matchId: saved.matchId,
        cycleId: saved.cycleId,
        seq: saved.seq,
        text: saved.text,
        source: saved.source === "ai" ? "ai" : "fallback",
        provider: saved.provider,
        model: saved.model,
        createdAt: saved.createdAt.toISOString(),
      };
      payloads.push(payload);

      if (this.onComplete) {
        await this.onComplete(payload);
      }
    }

    return payloads;
  }
}

export const commentaryQueue = new CommentaryQueue();
