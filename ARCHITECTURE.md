# Krikbuzz Live — System Architecture

## 1. High-Level System Architecture

```mermaid
flowchart LR
    User["Fan / Admin Browser (React + Vite + PWA)"] -->|HTTPS / REST| Express["Express.js API Server"]
    User -->|WSS /ws?matchId=demo&since=seq| WSHub["Native WebSocket Hub (ws)"]
    Express --> AuthMW["JWT + RBAC + Zod + Rate Limiter"]
    Express --> Sim["Cricket Match Simulator (2s interval)"]
    Sim -->|ACID Transaction| PG[("Neon PostgreSQL (Prisma ORM)")]
    Sim -->|Immediate Broadcast| WSHub
    Sim -->|Async Bounded Queue| AIQ["Commentary & Moderation Workers"]
    AIQ -->|HTTPS REST| Gemini["Google Gemini API + Deterministic Fallback"]
    WSHub <-->|Pub/Sub| Redis[("Redis (Optional Multi-Instance)")]
    Sim <-->|Distributed Lock| Redis
    WSHub -->|Web Push VAPID| User
```

## 2. Database Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ PREDICTION : submits
    USER ||--o{ CHAT_MESSAGE : posts
    USER ||--o{ PUSH_SUBSCRIPTION : subscribes
    MATCH ||--o{ MATCH_CYCLE : has
    MATCH_CYCLE ||--o{ INNINGS : contains
    TEAM ||--o{ PLAYER : rosters
    INNINGS ||--o{ BALL : records
    INNINGS ||--o{ BATTER_STATS : tracks
    INNINGS ||--o{ BOWLER_STATS : tracks
    BALL ||--o| COMMENTARY : describes
    MATCH_CYCLE ||--o{ INNINGS_SUMMARY : summarizes
```

## 3. Core Data Model & Uniqueness Guarantees
Defined in `backend/prisma/schema.prisma`:
- **`Match` & `MatchCycle`**: `demo` match cycles continuously across T20 matches (`cycleNumber` increments while `Match.currentSeq` never resets).
- **`Ball`**: enforces `@@unique([matchId, seq])` and `@@unique([cycleId, inningsNumber, overNumber, ballInOver])` to prevent duplicate deliveries and duplicate sequence numbers under concurrency.
- **`Prediction`**: enforces `@@unique([userId, cycleId, inningsNumber, overNumber])` and tracks `isScored` so `scorePredictionBucket` never double-credits `User.totalPoints`.
- **`BatterStats` / `BowlerStats`**: unique per `(inningsId, playerId)`.

## 4. API Request Flow
1. Request enters `backend/src/app.ts` through `helmet`, `cors`, `express.json({ limit: "256kb" })`, and `apiRateLimiter`.
2. Protected endpoints run `requireAuth` (`backend/src/middleware/auth.ts`) and `requireAdmin` for `/api/matches/:id/simulate`.
3. Inputs are validated with shared Zod schemas from `shared/src/index.ts`.
4. Controllers (`backend/src/controllers/`) call Prisma transactions or grounded services and delegate errors to `errorHandler`.

## 5. WebSocket Communication & Reconnection Algorithm
Implemented in `backend/src/websocket/wsHub.ts` (server) and `frontend/src/hooks/useMatchStream.ts` (client):
1. Client tracks `lastSeq` in memory and `localStorage`.
2. On disconnect, client reconnects with exponential backoff (`1s -> 2s -> 4s -> 8s -> 15s`) to `/ws?matchId=demo&since=<lastSeq>`.
3. Server registers the socket, sets `isReplaying = true`, and buffers any newly committed live events into `client.buffer`.
4. Server queries PostgreSQL for `highWaterSeq` and all committed `Ball` rows with `seq > since` in ascending order (`getBallsSince`).
5. Server sends missed deliveries in ascending order, drains `client.buffer` skipping any `seq <= lastSentSeq`, marks `isReplaying = false`, and emits `replay_complete`.
6. Heartbeat `ping`/`pong` runs every 25s to clean up dead connections; `bufferedAmount > 2MB` triggers backpressure protection.

## 6. Prediction Locking & Scoring
- **Locking** (`submitPrediction` in `backend/src/controllers/matchController.ts`): runs inside a transaction, rejects completed innings/overs, and checks `ball.count({ cycleId, inningsNumber, overNumber }) > 0` so predictions lock on the very first delivery (including wides/no-balls).
- **Scoring** (`matchSimulator.ts` + `scorePredictionBucket` in `shared/src/index.ts`):
  - Buckets: `0-5`, `6-10`, `11+` (extras included in over total).
  - Exact bucket = `10` pts, adjacent bucket = `3` pts, non-adjacent = `0` pts.
  - Updates `Prediction` atomically with `where: { id, isScored: false }` (`updateMany`) before incrementing `User.totalPoints`.

## 7. AI Grounding & Commentary Pipeline
- **Commentary (`backend/src/ai/commentary.ts`)**: deliveries commit and broadcast immediately; commentary is enqueued into a bounded async queue (`maxQueueSize = 40`, `batchSize = 5`, `maxBatchWaitMs = 10000`, `minAiBatchIntervalMs = 8500`) that calls Gemini once per 5 deliveries with JSON response parsing, per-line number validation (`validateCommentaryLine`), and honest `source: "ai" | "fallback"` labeling.
- **Provider Fallback (`backend/src/ai/provider.ts`)**: reads `GEMINI_MODEL` (`gemini-3.6-flash`) as primary and maintains per-model cooldowns so `429`/`503`/`404` responses automatically fail over to `gemini-3.5-flash-lite` and `gemini-flash-lite-latest` without blocking interactive endpoints.
- **Ask the Match (`backend/src/ai/askMatch.ts`)**:
  1. `classifyMatchQuestion` rejects out-of-scope and prompt-injection queries with `"I can only answer questions supported by the available data for this match."`
  2. Approved intent selects a deterministic Prisma query and computes exact math in TypeScript.
  3. Optional Gemini phrasing is validated (`validateGroundedAnswer`) so no unverified numbers can appear; otherwise deterministic templates are returned.
- **Moderation (`backend/src/ai/moderation.ts`)**: normalized multi-language rule filter (English, Hindi, Telugu, transliterated abuse + spam URLs) followed by optional Gemini classification; rejects unsafe messages with HTTP `422`.

## 8. Colocation, Latency Optimization & Scaling Strategy (100,000 Fans)
- **Region Colocation:** Production `caring-vision` runs in Railway Singapore (`asia-southeast1-eqsg3a`) colocated with Neon PostgreSQL (`aws-ap-southeast-1`), reducing `$transaction` latency from `~4,331 ms` (Amsterdam) to `~60–86 ms`.
- **Lean Payloads & Pipeline:** `stepMatch` pipelines DB writes inside a single `Promise.all` block, updates the in-memory `MatchSnapshot` immediately after commit without post-commit snapshot round-trips, strips redundant `recentBalls` from live WS `ball` frames, and serializes JSON once per broadcast (`lastSerializeMs < 0.1 ms`).
- **Redis Multi-Instance & 100k Scale:** `backend/src/config/redis.ts` provides Redis Pub/Sub (`krikbuzz:events`), distributed simulator lock (`lock:simulator:demo`), and sliding-window rate limiting (`rl:chat:*`) with single-instance fallback when `REDIS_URL` is absent. For 100,000 concurrent fans, scale stateless Express + `ws` pods behind a WebSocket-sticky load balancer with Redis Pub/Sub and Neon read replicas.
