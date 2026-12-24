import type { NextFunction, Request, Response } from "express";
import {
  askSchema,
  chatSchema,
  predictionSchema,
  pushSubscriptionSchema,
  simulateSchema,
} from "@krikbuzz/shared";
import { answerMatchQuestion } from "../ai/askMatch";
import { moderateChatMessage } from "../ai/moderation";
import { getAiRuntimeStats } from "../ai/provider";
import { prisma } from "../config/prisma";
import { redisCoordinator } from "../config/redis";
import type { AuthenticatedRequest } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { pushService } from "../services/pushService";
import {
  getBallsSince,
  getMatchLeaderboard,
  getMatchSnapshot,
} from "../services/snapshotService";
import { matchSimulator } from "../simulator/matchSimulator";
import { wsHub } from "../websocket/wsHub";

function getParamString(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? "";
  return val ?? "";
}

function bucketToPrisma(bucket: "0-5" | "6-10" | "11+") {
  if (bucket === "0-5") return "BUCKET_0_5" as const;
  if (bucket === "6-10") return "BUCKET_6_10" as const;
  return "BUCKET_11_PLUS" as const;
}

function prismaToBucket(bucket: "BUCKET_0_5" | "BUCKET_6_10" | "BUCKET_11_PLUS") {
  if (bucket === "BUCKET_0_5") return "0-5" as const;
  if (bucket === "BUCKET_6_10") return "6-10" as const;
  return "11+" as const;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "FN";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export async function health(_req: Request, res: Response): Promise<void> {
  let dbConnected = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  res.status(200).json({
    status: "ok",
    database: dbConnected ? "connected" : "degraded",
    redis: redisCoordinator.isReady() ? "connected" : "single-instance",
    wsClients: wsHub.getConnectedCount(),
    latencyMetrics: matchSimulator.getLatencyStats(),
    ai: getAiRuntimeStats(),
    timestamp: new Date().toISOString(),
  });
}

export async function listMatches(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });

    const snapshots = (
      await Promise.all(matches.map((m) => getMatchSnapshot(m.id)))
    ).filter((s): s is NonNullable<typeof s> => s !== null);

    res.json({ matches: snapshots });
  } catch (err) {
    next(err);
  }
}

export async function getMatchById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const snapshot = wsHub.getCachedSnapshot(matchId) ?? (await getMatchSnapshot(matchId));
    if (!snapshot) {
      throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
    }
    res.json({ match: snapshot });
  } catch (err) {
    next(err);
  }
}

export async function getBalls(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
    }

    const sinceRaw = req.query.since;
    const since =
      typeof sinceRaw === "string" && !Number.isNaN(Number(sinceRaw))
        ? Math.max(0, Math.floor(Number(sinceRaw)))
        : 0;

    const balls = await getBallsSince(matchId, since);
    res.json({ balls });
  } catch (err) {
    next(err);
  }
}

export async function submitPrediction(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, "Authentication required", "UNAUTHORIZED");
    }
    const matchId = getParamString(req.params.id);
    const parsed = predictionSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match || !match.currentCycleId) {
        throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
      }

      if (parsed.innings !== match.currentInningsNumber) {
        throw new AppError(
          409,
          `Predictions are only open for the active innings (${match.currentInningsNumber})`,
          "INNINGS_LOCKED"
        );
      }

      const innings = await tx.innings.findUnique({
        where: {
          cycleId_inningsNumber: {
            cycleId: match.currentCycleId,
            inningsNumber: parsed.innings,
          },
        },
      });

      if (!innings || innings.isCompleted) {
        throw new AppError(409, "Current innings is already completed", "INNINGS_COMPLETED");
      }

      if (parsed.over <= innings.completedOvers) {
        throw new AppError(
          409,
          `Over ${parsed.over} is already completed`,
          "OVER_COMPLETED"
        );
      }

      // Lock immediately on the first delivery of the over (including wides/no-balls)
      const ballsInOver = await tx.ball.count({
        where: {
          cycleId: match.currentCycleId,
          inningsNumber: parsed.innings,
          overNumber: parsed.over,
        },
      });

      if (ballsInOver > 0) {
        throw new AppError(
          409,
          `Over ${parsed.over} has already started and predictions are locked`,
          "OVER_LOCKED"
        );
      }

      return tx.prediction.create({
        data: {
          userId: req.user!.id,
          matchId,
          cycleId: match.currentCycleId,
          inningsNumber: parsed.innings,
          overNumber: parsed.over,
          bucket: bucketToPrisma(parsed.bucket),
        },
      });
    }, { maxWait: 10000, timeout: 15000 });

    res.status(201).json({
      prediction: {
        id: created.id,
        matchId: created.matchId,
        cycleId: created.cycleId,
        innings: created.inningsNumber,
        over: created.overNumber,
        bucket: prismaToBucket(created.bucket),
        isScored: created.isScored,
        pointsAwarded: created.pointsAwarded,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      next(
        new AppError(
          409,
          "You have already submitted a prediction for this over in this match cycle",
          "DUPLICATE_PREDICTION"
        )
      );
      return;
    }
    next(err);
  }
}

export async function getMyPredictions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, "Authentication required", "UNAUTHORIZED");
    }
    const matchId = getParamString(req.params.id);
    const rows = await prisma.prediction.findMany({
      where: { userId: req.user.id, matchId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { cycle: { select: { cycleNumber: true } } },
    });

    res.json({
      predictions: rows.map((p) => ({
        id: p.id,
        matchId: p.matchId,
        cycleId: p.cycleId,
        cycleNumber: p.cycle.cycleNumber,
        innings: p.inningsNumber,
        over: p.overNumber,
        bucket: prismaToBucket(p.bucket),
        actualOverRuns: p.actualOverRuns,
        pointsAwarded: p.pointsAwarded,
        isScored: p.isScored,
        createdAt: p.createdAt.toISOString(),
        scoredAt: p.scoredAt?.toISOString() ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function getLeaderboard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const result = await getMatchLeaderboard(matchId, req.user?.id);
    res.json({
      leaderboard: result.entries,
      entries: result.entries,
      currentUserRank: result.currentUserRank,
    });
  } catch (err) {
    next(err);
  }
}

export async function getChatMessages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const rows = await prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    res.json({
      messages: [...rows].reverse().map((m) => ({
        id: m.id,
        matchId: m.matchId,
        userId: m.userId,
        userName: m.userName,
        userInitials: m.userInitials,
        text: m.text,
        moderationStatus: m.moderationStatus,
        moderationProvider: m.moderationProvider,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function postChatMessage(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, "Authentication required", "UNAUTHORIZED");
    }
    const matchId = getParamString(req.params.id);
    const parsed = chatSchema.parse(req.body);

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
    }

    const moderation = await moderateChatMessage(parsed.text);
    if (!moderation.allowed) {
      res.status(422).json({
        error: moderation.reason || "Message rejected by moderation",
        code: "MODERATION_REJECTED",
      });
      return;
    }

    const created = await prisma.chatMessage.create({
      data: {
        matchId,
        userId: req.user.id,
        userName: req.user.name,
        userInitials: getInitials(req.user.name),
        text: parsed.text.trim(),
        moderationStatus: "approved",
        moderationProvider: moderation.provider,
      },
    });

    const payload = {
      id: created.id,
      matchId: created.matchId,
      userId: created.userId,
      userName: created.userName,
      userInitials: created.userInitials,
      text: created.text,
      moderationStatus: created.moderationStatus,
      moderationProvider: created.moderationProvider,
      createdAt: created.createdAt.toISOString(),
    };

    await wsHub.broadcast({
      type: "chat",
      matchId,
      message: payload,
    });

    res.status(201).json({ message: payload });
  } catch (err) {
    next(err);
  }
}

export async function getCommentary(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const rows = await prisma.commentary.findMany({
      where: { matchId },
      orderBy: { seq: "desc" },
      take: 40,
    });
    res.json({
      commentary: rows.map((c) => ({
        id: c.id,
        matchId: c.matchId,
        cycleId: c.cycleId,
        seq: c.seq,
        text: c.text,
        source: c.source === "ai" ? "ai" : "fallback",
        provider: c.provider,
        model: c.model,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function askMatch(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const parsed = askSchema.parse(req.body);
    const result = await answerMatchQuestion(matchId, parsed.question);
    res.json({
      answer: result.answer,
      supported: result.supported,
      intent: result.intent,
      source: result.source,
      facts: result.facts,
    });
  } catch (err) {
    next(err);
  }
}

export async function simulateMatch(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = getParamString(req.params.id);
    const parsed = simulateSchema.parse(req.body ?? {});

    if (parsed.action === "pause") {
      matchSimulator.pause();
      res.json({ status: "paused", isPaused: true });
      return;
    }
    if (parsed.action === "resume") {
      matchSimulator.resume();
      res.json({ status: "running", isPaused: false });
      return;
    }
    if (parsed.action === "status") {
      const snapshot = await getMatchSnapshot(matchId);
      res.json({
        status: matchSimulator.isPaused() ? "paused" : "running",
        isPaused: matchSimulator.isPaused(),
        wsClients: wsHub.getConnectedCount(matchId),
        match: snapshot,
      });
      return;
    }
    if (parsed.action === "restart_cycle") {
      const snapshot = await matchSimulator.restartCycle(matchId);
      res.json({ status: "restarted", match: snapshot });
      return;
    }

    const forceWicket = parsed.action === "trigger_wicket";
    const result = await matchSimulator.stepMatch(matchId, forceWicket);
    res.json({
      status: "stepped",
      ball: result?.ball ?? null,
      match: result?.snapshot ?? null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getVapidKey(_req: Request, res: Response): Promise<void> {
  res.json({ publicKey: pushService.getPublicKey() });
}

export async function subscribePush(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = pushSubscriptionSchema.parse(req.body);
    await pushService.subscribe({
      userId: req.user?.id,
      matchId: parsed.matchId,
      endpoint: parsed.subscription.endpoint,
      p256dh: parsed.subscription.keys.p256dh,
      auth: parsed.subscription.keys.auth,
    });
    res.status(201).json({ subscribed: true });
  } catch (err) {
    next(err);
  }
}

export async function unsubscribePush(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
    if (!endpoint) {
      throw new AppError(400, "Subscription endpoint is required", "VALIDATION_ERROR");
    }
    await pushService.unsubscribe(endpoint);
    res.json({ subscribed: false });
  } catch (err) {
    next(err);
  }
}
