import { Router } from "express";
import * as authController from "../controllers/authController";
import * as matchController from "../controllers/matchController";
import { optionalAuth, requireAdmin, requireAuth } from "../middleware/auth";
import {
  apiRateLimiter,
  authRateLimiter,
  chatSlidingWindowRateLimiter,
} from "../middleware/rateLimit";

export const apiRouter = Router();

apiRouter.use(apiRateLimiter);

// Health check
apiRouter.get("/health", matchController.health);

// Auth routes
apiRouter.post("/auth/signup", authRateLimiter, authController.signup);
apiRouter.post("/auth/login", authRateLimiter, authController.login);
apiRouter.get("/auth/me", requireAuth, authController.me);

// Matches & live ball feed
apiRouter.get("/matches", matchController.listMatches);
apiRouter.get("/matches/:id", matchController.getMatchById);
apiRouter.get("/matches/:id/balls", matchController.getBalls);

// Predictions & Leaderboard
apiRouter.post("/matches/:id/predictions", requireAuth, matchController.submitPrediction);
apiRouter.get("/matches/:id/predictions/me", requireAuth, matchController.getMyPredictions);
apiRouter.get("/matches/:id/leaderboard", optionalAuth, matchController.getLeaderboard);

// Chat & Commentary & AI Ask
apiRouter.get("/matches/:id/chat", matchController.getChatMessages);
apiRouter.post(
  "/matches/:id/chat",
  requireAuth,
  chatSlidingWindowRateLimiter,
  matchController.postChatMessage
);
apiRouter.get("/matches/:id/commentary", matchController.getCommentary);
apiRouter.post("/matches/:id/ask", matchController.askMatch);

// Admin match control
apiRouter.post(
  "/matches/:id/simulate",
  requireAuth,
  requireAdmin,
  matchController.simulateMatch
);

// Web Push notifications (bonus)
apiRouter.get("/push/vapid-key", matchController.getVapidKey);
apiRouter.post("/push/subscribe", optionalAuth, matchController.subscribePush);
apiRouter.delete("/push/unsubscribe", matchController.unsubscribePush);
