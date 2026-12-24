import rateLimit from "express-rate-limit";
import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "./auth";
import { redisCoordinator } from "../config/redis";

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please try again shortly.", code: "RATE_LIMIT" },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Rate limit exceeded. Please slow down.", code: "RATE_LIMIT" },
});

export async function chatSlidingWindowRateLimiter(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: "Authentication required", code: "UNAUTHORIZED" });
    return;
  }

  const rawId = req.params.id;
  const matchId = (Array.isArray(rawId) ? rawId[0] : rawId) || "demo";
  const result = await redisCoordinator.checkSlidingWindow(
    `chat:${matchId}:${userId}`,
    5,
    10_000
  );

  if (!result.allowed) {
    res.setHeader("Retry-After", String(result.retryAfterSeconds));
    res.status(429).json({
      error: "Rate limit exceeded: maximum 5 chat messages per 10 seconds.",
      code: "CHAT_RATE_LIMIT",
      retryAfterSeconds: result.retryAfterSeconds,
    });
    return;
  }

  next();
}
