# Krikbuzz Live — Test Report

## 1. Build Verification
- `npm run build` (`@krikbuzz/shared`, `prisma generate`, `@krikbuzz/backend`, `@krikbuzz/frontend`): **PASSED** (0 errors).

## 2. Unit Tests (`npm test`)
- Command: `vitest run backend/tests/unit`
- Result: **2 files passed, 10/10 tests passed**
  - `backend/tests/unit/cricketRules.test.ts` (6/6 passed): overs formatting, zero-denominator run rates, wides/no-balls/free-hits, strike rotation & over end bowler change, wickets & partnerships, 10-wicket / 20-over / target chase completion, win-by-runs/wickets/tie results.
  - `backend/tests/unit/predictionsAndAi.test.ts` (4/4 passed): prediction scoring (10/3/0), English/Hindi/Telugu/spam chat moderation, Ask the Match intent classification & out-of-scope/prompt-injection rejection, grounded commentary validation rejecting hallucinated stats.

## 3. Database Integration, 50-Client Load & E2E Tests
- **Local Status:** Blocked on local network DNS (`192.168.29.1` returns `RCODE_REFUSED` for `*.c-5.ap-southeast-1.aws.neon.tech`), so live DB integration, 50-client WebSocket load, and Playwright E2E tests are pending Railway deployment (or local DNS switch to `1.1.1.1`/`8.8.8.8`).
- Will be updated with exact observed measurements after deployment verification.
