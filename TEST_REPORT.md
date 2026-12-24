# Krikbuzz Live — Test Report

## 1. Build Verification
- `npm run build` (`@krikbuzz/shared`, `prisma generate`, `@krikbuzz/backend`, `@krikbuzz/frontend`): **PASSED** (0 TypeScript/Vite errors).

## 2. Unit Tests (`npm test`)
- Command: `vitest run backend/tests/unit`
- Result: **2 files passed, 11/11 tests passed**
  - `backend/tests/unit/cricketRules.test.ts` (6/6 passed): overs formatting, zero-denominator run rates, wides/no-balls/free-hits, strike rotation & over-end bowler change, wickets & partnerships, 10-wicket / 20-over / target chase completion, win-by-runs/wickets/tie results.
  - `backend/tests/unit/predictionsAndAi.test.ts` (5/5 passed): prediction scoring (`10`/`3`/`0`), English/Hindi/Telugu/spam chat moderation, Ask the Match intent classification & out-of-scope/prompt-injection rejection, grounded commentary validation rejecting hallucinated stats, and configurable LLM provider adapter verification.

## 3. Local Isolated PostgreSQL Integration Tests (`npm run test:integration`)
- Command: `vitest run backend/tests/integration` (powered by `@electric-sql/pglite` + `@electric-sql/pglite-socket` applying `backend/prisma/migrations/20261224000000_init/migration.sql`)
- Result: **1 file passed, 1/1 comprehensive integration suite passed (0 unhandled errors)**
  - Verified `/api/health`, signup (`fan` role enforced), duplicate email (`409`), bad login (`401`), fan admin denial (`403`), admin simulate (`200`), concurrent prediction race (`Promise.all` -> `201` + `409`), 1st-ball lock (`409`), automatic over-completion scoring, chat rate limit (`5x 201` -> `429`), abusive moderation (`422`), grounded Ask & refusal, and WebSocket ordered `since` replay.

## 4. Live API Contract, Gemini AI & Auto-Scoring Verification (`caring-vision` Singapore)
- Target: `https://krikbuzz-live-production-d853c464.up.railway.app`
- Verified checks:
  - `GET /api/health` -> `200 { status: "ok", database: "connected" }`
  - `ai.configured: true`, `primaryModel: "gemini-3.6-flash"`, fallback models `["gemini-3.5-flash-lite", "gemini-flash-lite-latest"]`
  - Live AI counts observed at `/api/health`: `commentaryAiBatches: 45`, `commentaryAiLines: 117`, `commentaryFallbackLines: 119`, `askAi: 1`, `moderationAi: 9`, `summaryAi: 2`, `providerErrors: 15` (`gemini-3.6-flash` HTTP 429 quota)
  - Live `POST /api/matches/demo/ask` -> `source: "ai"`, `supported: true`
  - Live `GET /api/matches/demo/commentary` -> `source: "ai"`, `provider: "gemini"`, `model: "gemini-flash-lite-latest"` / `"gemini-3.5-flash-lite"`
  - Live `inningsSummaries` -> `source: "ai"` with exactly 3 grounded highlights
  - Live `chat` messages -> `moderationProvider: "gemini:gemini-3.5-flash-lite"`, `5x 201` -> 6th `429`, abusive `422`
  - Live prediction auto-scoring -> `cycle 10, inn 2, over 13 -> actualOverRuns: 12, pointsAwarded: 3, isScored: true`, leaderboard `rank: 7`

## 5. Three Independent 50-Client WebSocket Load & Reconnect Replay Runs (`caring-vision` Singapore)
- Target: `wss://krikbuzz-live-production-d853c464.up.railway.app/ws?matchId=demo`
- Command: `npm run test:load` (`50` simultaneous clients, `6` deliveries verified per client = `380` total deliveries/run, `10` reconnecting clients/run):

| Run | Clock Offset | Clock-Adjusted Broadcast (Med / P95 / P99 / Max) | DB-Age Latency (Med / P95 / P99 / Max) | Raw Unadjusted (Med / Max) | Server Tx / Serialize / Broadcast | Dups / Out-of-Order | Reconnects |
|---|---|---|---|---|---|---|---|
| Run 1 (`since=2259`) | `-618 ms` | `141 / 251 / 632 / 857 ms` | `166 / 281 / 662 / 887 ms` | `759 / 1475 ms` | `71.92 / 0.047 / 1.914 ms` | `0 / 0` | `10` (`min 2`) |
| Run 2 (`since=2268`) | `-626 ms` | `123 / 135 / 137 / 138 ms` | `150 / 649 / 778 / 784 ms` | `749 / 764 ms` | `77.93 / 0.046 / 9.232 ms` | `0 / 0` | `10` (`min 2`) |
| Run 3 (`since=2277`) | `-613 ms` | `140 / 155 / 160 / 161 ms` | `167 / 498 / 579 / 620 ms` | `753 / 774 ms` | `64.15 / 0.060 / 7.535 ms` | `0 / 0` | `10` (`min 2`) |

## 6. Playwright E2E, Responsive & Offline PWA Verification
- Target: `https://krikbuzz-live-production-d853c464.up.railway.app`
- Command: `npm run test:e2e`
- Result: **1 passed (14.7s)** across `320px`, `375px`, `390px`, `768px`, `1024px`, `1366px`, `1920px` (`0` overflow, `0` console errors) + Offline PWA mode verified.
