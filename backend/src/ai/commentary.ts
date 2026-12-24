import type { BallPayload, CommentaryPayload } from "@krikbuzz/shared";
import { prisma } from "../config/prisma";
import { logger } from "../utils/logger";
import { getLLMProvider } from "./provider";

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

  // Guard against hallucinated large scores or invented records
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
  private readonly queue: BallPayload[] = [];
  private readonly pendingBallIds = new Set<string>();
  private processing = false;
  private lastAiCallAt = 0;
  private readonly minAiIntervalMs = 4000; // quota-aware pacing for 2s simulator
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
    void this.drain();
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.queue.length > 0) {
        const ball = this.queue.shift();
        if (!ball) break;
        try {
          await this.processBall(ball);
        } catch (err) {
          logger.warn("Commentary processing failed for ball", {
            seq: ball.seq,
            error: err instanceof Error ? err.message : String(err),
          });
        } finally {
          this.pendingBallIds.delete(ball.id);
        }
      }
    } finally {
      this.processing = false;
    }
  }

  async processBall(ball: BallPayload): Promise<CommentaryPayload> {
    const provider = getLLMProvider();
    let text = buildDeterministicCommentary(ball);
    let source: "ai" | "fallback" = "fallback";
    let providerName = "deterministic";
    let modelName: string | null = null;

    const now = Date.now();
    const isPriorityBall = ball.isWicket || ball.isBoundaryFour || ball.isBoundarySix || ball.ballInOver === 6;
    const withinBudget = now - this.lastAiCallAt >= this.minAiIntervalMs || isPriorityBall;

    if (provider.isConfigured() && withinBudget) {
      this.lastAiCallAt = now;
      const prompt = `Write ONE vivid cricket commentary sentence (max 28 words) using ONLY these verified facts. Do NOT invent player stats, records, or numbers not listed.
Facts:
- Innings: ${ball.inningsNumber}, Over ${ball.overNumber - 1}.${ball.ballInOver}
- Bowler: ${ball.bowlerName}, Batter: ${ball.batterName}
- Outcome: ${ball.outcomeLabel}, Runs off bat: ${ball.runsOffBat}, Extras: ${ball.extras} (${ball.extraType}), Wicket: ${ball.isWicket ? ball.wicketType || "yes" : "no"}
- Score after delivery: ${ball.scoreRunsAfter}/${ball.scoreWicketsAfter} (${ball.oversAfter} overs)`;

      const aiRes = await provider.generateText(prompt, {
        temperature: 0.4,
        maxOutputTokens: 70,
        timeoutMs: 3000,
      });

      if (aiRes && validateCommentaryLine(aiRes.text, ball)) {
        text = aiRes.text.replace(/\s+/g, " ").trim();
        source = "ai";
        providerName = aiRes.provider;
        modelName = aiRes.model;
      }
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

    if (this.onComplete) {
      await this.onComplete(payload);
    }

    return payload;
  }
}

export const commentaryQueue = new CommentaryQueue();
