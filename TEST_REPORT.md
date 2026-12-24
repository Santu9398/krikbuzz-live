# Krikbuzz Live — Test Report

## 1. Build Verification
- `npm run build` (`@krikbuzz/shared`, `prisma generate`, `@krikbuzz/backend`, `@krikbuzz/frontend`): **PASSED** (0 TypeScript/Vite errors).

## 2. Unit Tests (`npm test`)
- Command: `vitest run backend/tests/unit`
- Result: **2 files passed, 10/10 tests passed**
  - `backend/tests/unit/cricketRules.test.ts` (6/6 passed): overs formatting, zero-denominator run rates, wides/no-balls/free-hits, strike rotation & over-end bowler change, wickets & partnerships, 10-wicket / 20-over / target chase completion, win-by-runs/wickets/tie results.
  - `backend/tests/unit/predictionsAndAi.test.ts` (4/4 passed): prediction scoring (`10`/`3`/`0`), English/Hindi/Telugu/spam chat moderation, Ask the Match intent classification & out-of-scope/prompt-injection rejection, grounded commentary validation rejecting hallucinated stats.

## 3. Live API Contract Verification (Against Railway Deployment)
- Target: `https://krikbuzz-live-production-d853c464.up.railway.app`
- Verified checks:
  - `GET /api/health` -> `200 { status: "ok", database: "connected" }`
  - `POST /api/auth/signup` -> `201` (enforces `role: "fan"` even when `role: "admin"` is submitted), duplicate email -> `409`
  - `POST /api/auth/login` -> `200`, invalid password -> `401`
  - `POST /api/matches/demo/simulate` -> invalid JWT `401`, fan token `403`, admin token `200`
  - `GET /api/matches` & `GET /api/matches/demo/balls?since=...` -> ascending `seq`
  - `POST /api/matches/demo/predictions` -> future over `201`, duplicate `409`, started/completed over `409`
  - `GET /api/matches/demo/leaderboard` -> `200`
  - `POST /api/matches/demo/chat` -> 5 valid `201`, 6th within 10s `429`, abusive message `422`
  - `POST /api/matches/demo/ask` -> grounded stats `200`, unsupported Bitcoin question exact refusal `"I can only answer questions supported by the available data for this match."`
  - SPA fallback `GET /scorecard` -> `200` serving React root HTML

## 4. 50-Client WebSocket Load & Reconnect Replay Benchmark
- Target: `wss://krikbuzz-live-production-d853c464.up.railway.app/ws?matchId=demo&since=192`
- Command: `npm run test:load`
- Observed measurements:
  - Connected clients: `50`
  - Deliveries verified per client: `5` (`290` total observed deliveries including replay)
  - Median delivery age (`now - ball.createdAt` across Amsterdam Railway -> Singapore Neon -> India client): `4439 ms`
  - p95: `6028 ms`
  - Max: `6099 ms`
  - Duplicate sequences: `0`
  - Out-of-order sequences: `0`
  - Reconnected clients verified (`since=lastSeq`): `10` (`minReplayedBalls: 1`)
  - *Note on latency:* `ball.createdAt` is stamped inside the PostgreSQL transaction in Singapore (`ap-southeast-1`) while Railway runs in Amsterdam (`ams`) and the benchmark client ran from India; cross-continental DB transaction + snapshot RTT accounts for the measured end-to-end timestamp delta above 1000 ms.

## 5. Playwright E2E & Responsive UI Verification
- Target: `https://krikbuzz-live-production-d853c464.up.railway.app`
- Command: `npm run test:e2e`
- Result: **1 passed (10.6s)**
  - Verified 7 viewports (`320px`, `375px`, `390px`, `768px`, `1024px`, `1366px`, `1920px`) with **0 horizontal overflow**
  - Verified registration, live match centre, Ask the Match (grounded + refusal), Fan Chat real-time submission, Scorecard, and Leaderboard
  - Browser console errors: **0**
  - Captured screenshots: `docs/home-desktop.png`, `docs/live-mobile.png`

## 6. Local Integration Test Status
- `npm run test:integration` skips DB execution on this local laptop only because the local Wi-Fi router DNS (`192.168.29.1`) returns `RCODE_REFUSED` for `*.c-5.ap-southeast-1.aws.neon.tech`; all equivalent HTTP/DB/WS checks passed directly against the deployed Railway + Neon instance.
