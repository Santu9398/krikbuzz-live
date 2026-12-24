# Krikbuzz Live — Test Report

## 1. Build Verification
- `npm run build` (`@krikbuzz/shared`, `prisma generate`, `@krikbuzz/backend`, `@krikbuzz/frontend`): **PASSED** (0 TypeScript/Vite errors).

## 2. Unit Tests (`npm test`)
- Command: `vitest run backend/tests/unit`
- Result: **2 files passed, 10/10 tests passed**
  - `backend/tests/unit/cricketRules.test.ts` (6/6 passed): overs formatting, zero-denominator run rates, wides/no-balls/free-hits, strike rotation & over-end bowler change, wickets & partnerships, 10-wicket / 20-over / target chase completion, win-by-runs/wickets/tie results.
  - `backend/tests/unit/predictionsAndAi.test.ts` (4/4 passed): prediction scoring (`10`/`3`/`0`), English/Hindi/Telugu/spam chat moderation, Ask the Match intent classification & out-of-scope/prompt-injection rejection, grounded commentary validation rejecting hallucinated stats.

## 3. Live API Contract & Scoring Verification (Against `caring-vision`)
- Target: `https://krikbuzz-live-production-d853c464.up.railway.app`
- Verified checks:
  - `GET /api/health` -> `200 { status: "ok", database: "connected" }`
  - `POST /api/auth/signup` -> `201` (enforces `role: "fan"` even when `role: "admin"` is submitted), duplicate email -> `409`
  - `POST /api/auth/login` -> `200`, invalid password -> `401`
  - `POST /api/matches/demo/simulate` -> invalid JWT `401`, fan token `403`, admin token `200`
  - `GET /api/matches/demo/balls?since=1580` -> `82` consecutive balls (`1581..1662`), `gaps: []`
  - `POST /api/matches/demo/predictions` -> `201` on open over, `409` duplicate, `409` locked/completed over, automatic scoring on over completion (`cycle 8, inn 1, over 2`: `actualOverRuns: 15`, `pointsAwarded: 3`, `isScored: true`, leaderboard `rank: 5`)
  - `POST /api/matches/demo/chat` -> `5x 201` -> 6th within 10s `429`; abusive message `422`
  - `POST /api/matches/demo/ask` -> grounded stats `200`, unsupported Bitcoin question exact refusal `"I can only answer questions supported by the available data for this match."`
  - `GET /api/matches/demo/commentary` -> verified `source: "fallback"`, `provider: "deterministic"` (`GEMINI_API_KEY` not configured)
  - SPA fallback `GET /scorecard` -> `200` serving React root HTML

## 4. 50-Client WebSocket Load & Reconnect Replay Benchmark
- Target: `wss://krikbuzz-live-production-d853c464.up.railway.app/ws?matchId=demo&since=1561`
- Command: `npm run test:load`
- Observed measurements:
  - Connected clients: `50`
  - Deliveries verified per client: `5` (`316` total observed deliveries including replay)
  - Broadcast latency (`now - broadcastedAt`, Railway `ams` -> India): median `1052 ms`, p95 `1429 ms`, max `1662 ms`
  - DB-age latency (`now - ball.createdAt`, Neon `ap-southeast-1` -> Railway `ams` -> India): median `2314 ms`, p95 `3705 ms`, max `3848 ms`
  - Duplicate sequences: `0`
  - Out-of-order sequences: `0`
  - Reconnected clients verified (`since=lastSeq`): `10` (`minReplayedBalls: 1`)

## 5. Playwright E2E, Responsive & Offline PWA Verification
- Target: `https://krikbuzz-live-production-d853c464.up.railway.app`
- Command: `npm run test:e2e`
- Result: **1 passed (15.0s)**
  - Verified 7 viewports (`320px`, `375px`, `390px`, `768px`, `1024px`, `1366px`, `1920px`) with **0 horizontal overflow**
  - Verified registration, live match centre, Ask the Match (grounded + refusal), Fan Chat real-time submission, Scorecard, Leaderboard
  - Verified **Offline PWA mode**: went offline (`setOffline(true)`), observed `"Offline mode active"` banner and verified cached `/scorecard` renders cleanly
  - Browser console errors: **0**
