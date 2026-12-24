# Krikbuzz Live — Interview Preparation Guide

Written specifically for a final-year B.Tech Computer Science student comfortable with **Java, SQL, and basic web development**, transitioning into **JavaScript/TypeScript, React, Node.js, Express.js, WebSockets, and PostgreSQL**.

---

## 1. Project Introduction (30-Second Elevator Pitch)
> "I built **Krikbuzz Live**, a real-time AI-powered cricket match centre deployed as a single-origin Node.js + React web application backed by Neon PostgreSQL and Prisma ORM. A server-side T20 simulator generates a ball every 2 seconds, stores it atomically in PostgreSQL, and broadcasts it over native WebSockets (`ws`) with zero-loss sequence replay on reconnect. Fans can predict upcoming over totals, compete on a live leaderboard, chat with multi-language AI moderation, and ask natural-language questions grounded strictly in real database statistics."

---

## 2. How Java/SQL Concepts Map to This Codebase

| Java / SQL Concept | Node.js / React Equivalent in Krikbuzz Live | File |
|---|---|---|
| Maven/Gradle multi-module | npm workspaces (`shared`, `backend`, `frontend`) | `package.json` |
| Spring Boot Controller | Express route handlers (`signup`, `login`, `submitPrediction`) | `backend/src/controllers/` |
| Spring Security Filter | Express middleware (`requireAuth`, `requireAdmin`) | `backend/src/middleware/auth.ts` |
| Hibernate / JPA | Prisma ORM (`prisma.$transaction`, `prisma.ball.create`) | `backend/prisma/schema.prisma` |
| JDBC Connection Pool | Neon pooled `DATABASE_URL` + direct `DATABASE_URL_UNPOOLED` | `backend/prisma/schema.prisma` |
| `ScheduledExecutorService` | `setInterval` simulator with single-flight & Redis lock | `backend/src/simulator/matchSimulator.ts` |
| JSP / Thymeleaf | React + TypeScript + Tailwind CSS SPA | `frontend/src/` |

---

## 3. Complete Folder & Important File Map
- `shared/src/index.ts` — Zod validation schemas (`signupSchema`, `predictionSchema`, `chatSchema`, `askSchema`) and shared cricket math (`formatOvers`, `calculateRunRate`, `scorePredictionBucket`).
- `backend/prisma/schema.prisma` — 14 PostgreSQL models with unique constraints (`[matchId, seq]`, `[userId, cycleId, inningsNumber, overNumber]`).
- `backend/src/server.ts` — Bootstraps Redis, Express app, WebSocket hub (`wsHub.attach`), simulator (`matchSimulator.start`), and graceful shutdown.
- `backend/src/simulator/cricketRules.ts` — Pure cricket rules (`pickWeightedOutcome`, `applyDeliveryToState`, `computeMatchResult`).
- `backend/src/simulator/matchSimulator.ts` — 2-second loop (`stepMatch`), ACID DB transactions, prediction auto-scoring, cycle looping.
- `backend/src/websocket/wsHub.ts` — Native `ws` server (`MatchWebSocketHub`), replay buffering, heartbeat ping/pong, backpressure guard.
- `backend/src/ai/commentary.ts` — Bounded async `CommentaryQueue`, `validateCommentaryLine`, `buildDeterministicCommentary`.
- `backend/src/ai/askMatch.ts` — Grounded Q&A (`classifyMatchQuestion`, `answerMatchQuestion`, `validateGroundedAnswer`).
- `backend/src/ai/moderation.ts` — `moderateChatMessage` (English/Hindi/Telugu rules + Gemini check).
- `frontend/src/hooks/useMatchStream.ts` — React WebSocket hook with `since` replay, exponential backoff, and offline `localStorage` cache.

---

## 4. Deep Dive: Top 10 Must-Know Technical Questions

### 1. How does a reconnecting fan receive missed deliveries without gaps or duplicates?
In `frontend/src/hooks/useMatchStream.ts`, the browser stores `lastSeqRef` both in memory and `localStorage`. When the socket drops and reconnects (with exponential backoff `1s -> 2s -> 4s -> 8s -> 15s`), it opens `/ws?matchId=demo&since=<lastSeq>`.  
On the server in `MatchWebSocketHub` (`backend/src/websocket/wsHub.ts`):
1. The socket is registered immediately with `isReplaying = true` so any brand-new live balls arriving during replay go into `client.buffer`.
2. `replayMissingEvents` reads `match.currentSeq` and calls `getBallsSince(matchId, since)` in ascending `seq` order from PostgreSQL.
3. After sending all missed rows, it sorts and drains `client.buffer`, skipping any `seq <= client.lastSentSeq` so duplicates are impossible, then sets `isReplaying = false` and emits `replay_complete`.

### 2. How do you prevent AI from inventing cricket statistics?
In `backend/src/ai/askMatch.ts` (`answerMatchQuestion`):
1. We **never** let the LLM write SQL or compute numbers.
2. `classifyMatchQuestion` maps the user's text to an approved intent (e.g., `top_scorer`, `current_run_rate`, `best_bowler`). Unrelated questions or prompt-injection attempts return `"I can only answer questions supported by the available data for this match."`
3. Backend TypeScript queries PostgreSQL via Prisma and computes all numbers deterministically (`calculateRunRate`, sorting `batterStats`).
4. Only the verified `facts` JSON is sent to Gemini for phrasing, and `validateGroundedAnswer` checks that every number in the AI's reply exists in `facts`. If validation fails or Gemini times out, a deterministic template is returned.

### 3. What breaks first when 100,000 fans connect simultaneously?
1. **OS file descriptors & socket memory**: Each TCP/WebSocket connection needs a file descriptor (`ulimit -n` defaults to 1024–65536 on Linux) and read/write buffers.
2. **Single-process CPU serialization**: Calling `JSON.stringify` 100,000 times inside one Node event loop per ball will block the 2-second simulator loop.
3. **Database connection exhaustion** if 100,000 clients hit REST endpoints simultaneously on reconnect.  
**Solution**: Run multiple stateless `ws` worker pods behind a load balancer, broadcast once via Redis Pub/Sub (`backend/src/config/redis.ts`), pre-serialize the JSON string once per ball, cache REST match snapshots for 1–2 seconds, and use Neon's `-pooler` connection string.

### 4. Why did you choose WebSockets (`ws`) instead of HTTP polling?
With HTTP polling every 2 seconds for 1,000 users, the server processes 500 HTTP requests/sec with repeated TLS handshakes, HTTP headers, and database reads even when nothing changed. A persistent `ws` connection (`backend/src/websocket/wsHub.ts`) keeps one lightweight TCP socket open and pushes each committed delivery in milliseconds with tiny frames.

### 5. How do you prevent duplicate predictions and late predictions?
In `submitPrediction` (`backend/src/controllers/matchController.ts`):
- **Database uniqueness**: `Prediction` has `@@unique([userId, cycleId, inningsNumber, overNumber])`. Concurrent requests from the same fan hit PostgreSQL constraint `P2002` and return HTTP `409`.
- **First-ball lock**: Inside a `prisma.$transaction`, the server counts `tx.ball.count({ where: { cycleId, inningsNumber, overNumber } })`. Even if the first delivery was a wide or no-ball (`isLegal: false`), `count > 0`, so late submissions are rejected with `409 OVER_LOCKED`.

### 6. How do you ensure the live feed continues when AI is slow or down?
In `matchSimulator.ts` (`stepMatch`), the simulator commits the `Ball` to PostgreSQL and immediately calls `wsHub.broadcast(...)`. Only **after** broadcasting does it call `commentaryQueue.enqueue(ball)`. `CommentaryQueue` (`backend/src/ai/commentary.ts`) batches up to `5` balls into one Gemini prompt (`minAiBatchIntervalMs = 8500ms`, `7000ms` timeout). In `backend/src/ai/provider.ts`, each model (`gemini-3.6-flash` primary -> `gemini-3.5-flash-lite` -> `gemini-flash-lite-latest`) has its own independent cooldown (`modelCooldownUntil`), so HTTP `429` on `gemini-3.6-flash` fails over automatically without blocking Ask the Match or Chat Moderation, and falls back to `buildDeterministicCommentary(ball)` (`source: "fallback"`) if all models are rate-limited.

### 7. How do you prevent two backend instances from generating the same delivery?
1. **Redis distributed lock** (`acquireLock("lock:simulator:demo", 4000)` in `backend/src/config/redis.ts`): Only the instance holding the lock runs `tickWithLock()`.
2. **PostgreSQL safety net**: `Ball` has `@@unique([matchId, seq])` and `@@unique([cycleId, inningsNumber, overNumber, ballInOver])`. Even if a lock expired during a pause, PostgreSQL rejects duplicate inserts.

### 8. How do you handle database failures?
- Every delivery, player stat update, and prediction scoring runs inside `prisma.$transaction` so partial state never commits.
- `GET /api/health` runs `SELECT 1` safely and reports `"degraded"` without crashing the process.
- On the client (`frontend/public/sw.js` + `useMatchStream.ts`), the last valid `MatchSnapshot` is cached in `localStorage` so fans can still read the scorecard offline.

### 9. How do you implement chat moderation?
In `postChatMessage` (`backend/src/controllers/matchController.ts`) and `moderateChatMessage` (`backend/src/ai/moderation.ts`):
1. `chatSlidingWindowRateLimiter` blocks >5 messages in 10 seconds with HTTP `429`.
2. Text is normalized (`@ -> a`, `3 -> e`, repeated letters collapsed) and checked against English, Hindi, Telugu, and spam patterns.
3. If `GEMINI_API_KEY` is present, Gemini performs semantic safety classification (`2500ms` timeout).
4. Any rejected message returns HTTP `422` **before** saving to PostgreSQL or broadcasting over WebSocket.

### 10. How do you calculate cricket overs and run rates?
In `shared/src/index.ts`:
- `formatOvers(legalBalls)`: `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`. Only legal deliveries increment `legalBalls` (wides and no-balls do not).
- `calculateRunRate(runs, legalBalls)`: `legalBalls <= 0 ? 0 : Number(((runs * 6) / legalBalls).toFixed(2))`.
- `calculateRequiredRunRate(remainingRuns, remainingLegalBalls)`: returns `0` safely if either value is `<= 0`, preventing division-by-zero (`NaN`/`Infinity`).

---

## 5. 50 Technical Interview Questions & Answers

### Section A: Architecture & Monorepo (Q1–Q8)
1. **Why use a monorepo with `shared`, `backend`, and `frontend`?**  
   `shared/src/index.ts` lets backend and frontend share exact Zod schemas (`signupSchema`, `predictionSchema`) and cricket math (`formatOvers`, `calculateRunRate`) without duplicating code.
2. **Why deploy frontend, REST API, and WebSockets on a single origin?**  
   In `backend/src/app.ts`, Express serves `frontend/dist`, `/api/*`, and `/ws` on the same port. This avoids cross-origin cookie/CORS headaches and ensures `wss://domain/ws` works cleanly on Railway.
3. **Why did you add a SPA fallback route `app.get("*")` in `backend/src/app.ts`?**  
   React Router routes like `/scorecard` or `/matches/demo` don't exist as files on disk; returning `frontend/dist/index.html` lets React Router render them on page refresh while skipping `/api` and `/ws`.
4. **How does graceful shutdown work in `backend/src/server.ts`?**  
   On `SIGINT`/`SIGTERM`, it stops the simulator timer, releases the Redis lock, closes all WebSocket clients (`wsHub.close()`), closes the HTTP server, closes Redis, and calls `disconnectPrisma()`.
5. **Why validate environment variables at startup in `backend/src/config/env.ts`?**  
   Fail-fast Zod validation prevents the server from booting in production with a weak default `JWT_SECRET` or invalid `PORT`.
6. **How is `trust proxy` used in Express?**  
   `app.set("trust proxy", 1)` ensures `express-rate-limit` reads the real client IP from Railway's reverse proxy `X-Forwarded-For` header.
7. **Why clamp `SIMULATOR_INTERVAL_MS` between `400` and `2900` ms?**  
   Guarantees deliveries arrive well within the <=3-second requirement while preventing accidental 0ms tight loops.
8. **What happens if `frontend/dist` hasn't been built during local dev?**  
   `fs.existsSync(indexHtml)` is false, so Express skips static serving while Vite dev server (`localhost:5173`) proxies `/api` and `/ws` to `localhost:3001` via `frontend/vite.config.ts`.

### Section B: PostgreSQL & Prisma ORM (Q9–Q17)
9. **Why does Neon provide both `DATABASE_URL` and `DATABASE_URL_UNPOOLED`?**  
   `DATABASE_URL` uses Neon's PgBouncer pooler for high-concurrency runtime queries; `DATABASE_URL_UNPOOLED` connects directly for `prisma migrate deploy` schema locks.
10. **Why store `Match.currentSeq` separately from `MatchCycle`?**  
    When a T20 match finishes and a new cycle starts, `cycleNumber` increments, but `currentSeq` keeps increasing monotonically so connected WebSocket clients never see sequence numbers reset.
11. **What prevents duplicate deliveries at the database level?**  
    `@@unique([matchId, seq])` and `@@unique([cycleId, inningsNumber, overNumber, ballInOver])` on `Ball` in `backend/prisma/schema.prisma`.
12. **How do you prevent `ballInOver` collisions when wides or no-balls occur?**  
    `ballInOver` counts all deliveries (legal + illegal) inside that `(cycleId, inningsNumber, overNumber)` (`existingOverDeliveries + 1`), while `legalBalls` only increments on legal deliveries.
13. **How is idempotent prediction scoring guaranteed?**  
    `matchSimulator.ts` uses `tx.prediction.updateMany({ where: { id: pred.id, isScored: false }, data: { isScored: true, ... } })` and only increments `User.totalPoints` when `updated.count === 1`.
14. **Why separate `BatterStats` and `BowlerStats` from `Ball`?**  
    Computing a full scorecard by scanning thousands of `Ball` rows on every request would be slow; pre-aggregated stats tables make `getMatchSnapshot` fast while keeping `Ball` as the immutable audit log.
15. **How does Prisma prevent SQL injection?**  
    All Prisma queries (`findUnique`, `create`, `$queryRaw` tagged templates) use parameterized bindings; user input is never concatenated into SQL strings.
16. **Why normalize emails to lowercase in `authController.ts`?**  
    Ensures `Fan@Example.com` and `fan@example.com` cannot create duplicate accounts and always match on login.
17. **What indexes did you add and why?**  
    `Ball([matchId, seq])` speeds up `since` replay queries; `Prediction([cycleId, inningsNumber, overNumber, isScored])` speeds up end-of-over scoring; `User([totalPoints DESC])` speeds up leaderboard sorting.

### Section C: Authentication, Security & RBAC (Q18–Q25)
18. **Why use `bcryptjs` instead of plain SHA-256 for passwords?**  
    `bcrypt` is an intentionally slow, salted adaptive hash function resistant to GPU brute-force attacks.
19. **How do you prevent privilege escalation during signup?**  
    `signup` in `backend/src/controllers/authController.ts` validates only `{ name, email, password }` via `signupSchema` and hardcodes `role: "fan"`, ignoring any `role` property sent by the client.
20. **How does `requireAdmin` work?**  
    `requireAuth` verifies the JWT signature and expiry (`jwt.verify`) and attaches `req.user`; `requireAdmin` checks `req.user.role === "admin"` on the server and returns `403 FORBIDDEN` otherwise.
21. **Why never commit `.env` or print secrets in logs?**  
    `.gitignore` excludes `.env` and `.env.*` (keeping only `.env.example` placeholders), so GitHub never receives `DATABASE_URL`, `JWT_SECRET`, or `GEMINI_API_KEY`.
22. **What security headers does `helmet()` add?**  
    `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Strict-Transport-Security`, and hides `X-Powered-By`.
23. **Why limit Express JSON body size to `256kb`?**  
    Prevents memory exhaustion / DoS attacks from oversized JSON payloads.
24. **How is XSS prevented in Fan Chat?**  
    React automatically escapes text rendered in JSX (`{m.text}`), and moderation rejects URLs/malicious patterns before saving.
25. **How are admin accounts created securely?**  
    Through protected environment variables (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) in `ensureSeedUsers()` (`backend/src/server.ts`) and `backend/prisma/seed.ts`, never exposed in frontend code or public docs.

### Section D: Cricket Engine & WebSockets (Q26–Q35)
26. **How does strike rotation work in `applyDeliveryToState`?**  
    Odd `runsOffBat` (1 or 3) swaps `strikerId` and `nonStrikerId`. At the end of a legal 6-ball over (`overCompleted`), strike swaps again and a new bowler is selected.
27. **How are free hits handled?**  
    A `NO_BALL` sets `freeHitPending = true`. On the next legal delivery, `isFreeHit` is recorded as true, non-run-out wickets are prevented in `pickWeightedOutcome`, and `freeHitPending` resets to false.
28. **How does a bowler get rotated after each over?**  
    `matchSimulator.ts` selects an eligible bowler from the bowling team different from `currentBowlerId` who has bowled fewer than 24 legal balls (4-over T20 limit).
29. **When does an innings end?**  
    In `applyDeliveryToState`: when `wickets >= 10`, `legalBalls >= 120`, or in innings 2 when `totalRuns >= targetRuns`.
30. **How does match looping work without manual intervention?**  
    When innings 2 ends, `stepMatch` computes the winner (`computeMatchResult`), closes `MatchCycle`, immediately creates `cycleNumber + 1` with innings 1, and emits `match_end` followed by `match_start`.
31. **What if a client disconnects mid-replay?**  
    `wsHub` checks `client.socket.readyState === WebSocket.OPEN` before every frame and cleans up closed sockets via `unregisterClient`.
32. **How does WebSocket heartbeat detect silent network drops?**  
    Every 25 seconds, `wsHub` marks `isAlive = false` and sends a protocol `ping`. If the client does not respond with `pong` before the next tick, `socket.terminate()` closes the dead socket.
33. **What is backpressure handling in `wsHub.ts`?**  
    `safeSend` checks `client.socket.bufferedAmount > 2 * 1024 * 1024` (2 MB) and drops frames for slow consumers instead of letting server RAM grow unbounded.
34. **Why include `snapshot` inside every `ball` WebSocket message?**  
    Clients update both the ball feed and full batter/bowler/run-rate scorecard atomically in one render without firing an extra REST request per ball.
35. **How does `useMatchStream` prevent duplicate balls on reconnect?**  
    It checks `if (ball.seq <= lastSeqRef.current) return;` and deduplicates the `balls` array by `seq`.

### Section E: Predictions, Chat & AI (Q36–Q45)
36. **How are prediction points calculated?**  
    `0-5`, `6-10`, `11+` are ordered buckets; exact match = `10`, distance 1 = `3`, distance 2 = `0` (`scorePredictionBucket`).
37. **Are wides and no-balls counted in over totals for predictions?**  
    Yes! `actualOverRuns` sums `Ball.totalRuns` (`runsOffBat + extras`) across all deliveries in that over.
38. **How does the 5 messages per 10 seconds chat rate limit work?**  
    `checkSlidingWindow` (`backend/src/config/redis.ts`) uses a Redis sorted set (`ZREMRANGEBYSCORE` + `ZCARD`) or an in-memory timestamp array per `chat:${matchId}:${userId}` returning HTTP `429` with `Retry-After`.
39. **Why normalize text before regex moderation?**  
    Simple leetspeak substitutions (`@ -> a`, `3 -> e`, `0 -> o`) and repeated letters (`aaaa -> aa`) catch obfuscated slurs before even calling the LLM.
40. **How do you handle 43,200 daily deliveries without blowing AI quotas?**  
    `CommentaryQueue` batches `5` deliveries into a single Gemini JSON prompt every `~10s` (`minAiBatchIntervalMs = 8500ms`), cutting daily requests ~5x, uses per-model cooldowns (`gemini-3.6-flash` -> `gemini-3.5-flash-lite` -> `gemini-flash-lite-latest`), and falls back transparently to `buildDeterministicCommentary` (`source: "fallback"`).
41. **Why never label fallback commentary as `source: "ai"`?**  
    Transparency and auditability: `Commentary.source` is strictly `"ai"` only when Gemini returned a valid response that passed `validateCommentaryLine`.
42. **What happens if Gemini takes 10 seconds to respond?**  
    `GeminiProvider.generateText` uses `AbortController` with a 2.5s–4.5s timeout so worker queues and HTTP endpoints never stall.
43. **How are innings summaries generated?**  
    At innings completion, `generateInningsSummary` produces **exactly 3 highlights** grounded in `Innings`, `BatterStats`, and `BowlerStats` and broadcasts `innings_end`.
44. **How does Voice Ask the Match work?**  
    `AskMatchPanel.tsx` uses browser `SpeechRecognition` / `webkitSpeechRecognition` to transcribe speech into the same `POST /api/matches/:id/ask` pipeline, falling back gracefully to text input when unsupported.
45. **How do Wicket Push Notifications work?**  
    `ProfilePage.tsx` subscribes via `ServiceWorkerRegistration.pushManager.subscribe` with the server's VAPID public key (`GET /api/push/vapid-key`), stores keys in `PushSubscription`, and `pushService.notifyWicket` sends Web Push alerts on wickets (cleaning up 404/410 tokens).

### Section F: Testing, PWA & Deployment (Q46–Q52)
46. **How does the Offline PWA work?**  
    `frontend/public/sw.js` caches the app shell and `/api/matches` responses (`DATA_CACHE`), while `useMatchStream` caches the latest `MatchSnapshot` + `lastUpdatedAt` in `localStorage`.
47. **What does the 50-client WebSocket load test verify?**  
    `scripts/ws-load-test.ts` estimates client-server clock offset via `/api/health`, connects 50 concurrent sockets, records raw, clock-adjusted, and DB-age latency (`median`, `p95`, `p99`, `max`), verifies `0` duplicates/out-of-order sequences, and checks 10 mid-stream disconnects replaying missed balls via `since`.
48. **How did you cut WebSocket latency from >2s down to ~140ms?**  
    By colocating Railway (`asia-southeast1-eqsg3a`, Singapore) with Neon (`aws-ap-southeast-1`, Singapore) (cutting `txDurationMs` from `4331 ms` to `60–86 ms`), pipelining writes inside `stepMatch`, stripping redundant `recentBalls` from live WS frames, and eliminating post-commit snapshot round-trips.
49. **Why use `vitest` + `supertest` + `PGlite` for backend tests?**  
    `vitest` runs fast unit tests (`cricketRules.test.ts`), and `@electric-sql/pglite` + `PGLiteSocketServer` runs an isolated real PostgreSQL instance in-memory locally so `apiAndWs.test.ts` tests real Prisma SQL, constraints, and WebSocket replay without touching production Neon.
50. **How does Railway know the container is healthy?**  
    `railway.json` sets `healthcheckPath: "/api/health"`, and `server.ts` binds to `0.0.0.0` on `process.env.PORT`.
51. **Why run `prisma migrate deploy` in the container `CMD` instead of build time?**  
    During `docker build`, private database network variables may not be injected; running `prisma migrate deploy` at container startup applies any pending migrations before the app accepts traffic.
52. **If you had 2 more weeks, what would you improve?**  
    Add multi-match tournament scheduling, Redis Streams for durable commentary job retries, and per-over Wagon Wheel / Manhattan Recharts visualizations.
