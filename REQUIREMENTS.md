# Krikbuzz Live — Requirements & Compliance Matrix

| ID | Category | Requirement | Implementation Location |
|---|---|---|---|
| R1 | Platform | Single-origin React + Express + Native WebSocket (`ws`) | `backend/src/server.ts`, `backend/src/app.ts`, `backend/src/websocket/wsHub.ts` |
| R2 | Database | Neon PostgreSQL + Prisma ORM with uniqueness & indexes | `backend/prisma/schema.prisma`, `backend/prisma/migrations/` |
| R3 | Auth & RBAC | Signup (`fan` only), Login, bcrypt, JWT, Admin route guard | `backend/src/controllers/authController.ts`, `backend/src/middleware/auth.ts` |
| R4 | Simulator | Always-live `demo` match (Hyderabad Hawks vs Bengaluru Blazers), 2s interval, legal/extras/free-hit/wickets/chases/looping | `backend/src/simulator/matchSimulator.ts`, `backend/src/simulator/cricketRules.ts`, `backend/src/simulator/teams.ts` |
| R5 | Realtime | Native `ws` `/ws?matchId=demo&since=seq`, replay + deduplication + heartbeat + backpressure | `backend/src/websocket/wsHub.ts`, `frontend/src/hooks/useMatchStream.ts` |
| R6 | Predictions | `0-5`, `6-10`, `11+` buckets, 1st-ball lock (incl. extras), 10/3/0 scoring, live leaderboard | `backend/src/controllers/matchController.ts`, `frontend/src/components/PredictionPanel.tsx` |
| R7 | Fan Chat | Persistent chat, 5 msgs/10s rolling limit (`429`), multi-language + AI moderation (`422`) | `backend/src/middleware/rateLimit.ts`, `backend/src/ai/moderation.ts`, `frontend/src/components/FanChatPanel.tsx` |
| R8 | AI Features | Non-blocking async commentary, grounded Ask the Match, 3-highlight innings summary | `backend/src/ai/commentary.ts`, `backend/src/ai/askMatch.ts`, `backend/src/ai/inningsSummary.ts` |
| R9 | Bonus | Redis Pub/Sub + lock, Offline PWA + Service Worker, Voice Ask, Wicket Web Push | `backend/src/config/redis.ts`, `frontend/public/sw.js`, `frontend/src/components/AskMatchPanel.tsx`, `backend/src/services/pushService.ts` |
| R10 | Security | Helmet, CORS, Zod, parameterized Prisma, rate limits, secret exclusion | `backend/src/app.ts`, `.gitignore`, `.env.example` |
