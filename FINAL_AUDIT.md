# Krikbuzz Live — Complete Requirement-by-Requirement Assessment Audit

**Audit Date:** 2026-12-24  
**Intended Production URL:** https://krikbuzz-live-production-d853c464.up.railway.app  
**Intended Railway Project / Service:** `caring-vision` (`4e71e9d7-37eb-447a-8de3-ac0351d62de1`) / `krikbuzz-live` (`a6faa52d-d434-4a9c-89e0-6eca40788a63`) / `production` (`asia-southeast1-eqsg3a`)  
**GitHub Repository:** https://github.com/Santu9398/krikbuzz-live (`main`)  
**Neon PostgreSQL Project:** `jolly-glitter-66906750` (`org-delicate-bird-26163042`, `aws-ap-southeast-1`)

---

## 1. Before vs After Comparison Table

| Dimension | Previous Result | Updated Result | Required Result | Status | Actual Supporting Evidence |
|---|---|---|---|---|---|
| Gemini AI Execution | `GEMINI_API_KEY` unset; `source: "fallback"` | Live Gemini calls active across Commentary (`117` lines), Ask (`source: "ai"`), Chat Moderation (`gemini:gemini-3.5-flash-lite`), and Innings Summary (`source: "ai"`, 3 highlights) | Real LLM execution with grounded fallback | **PASS** | `/api/health` `ai.counts`: `commentaryAiBatches: 45`, `commentaryAiLines: 117`, `askAi: 1`, `moderationAi: 9`, `summaryAi: 2`, `providerErrors: 15` (`gemini-3.6-flash` HTTP 429 handled by per-model fallback) |
| 50-Client WebSocket Latency | Median `1052 ms`, P95 `1429 ms`, Max `1662 ms`, DB age `2314 ms` (`ams` <-> `ap-southeast-1`) | 3 independent 50-client runs in Singapore: clock-adjusted median `123–141 ms`, P95 `135–251 ms`, P99 `137–632 ms`, Max `138–857 ms`, DB age median `150–167 ms` | `< 1000 ms` delivery latency under 50 clients | **PASS** | `npm run test:load` Runs 1–3 (`380` deliveries/run, `0` dups, `0` out-of-order); server `txDurationMs` dropped from `4331 ms` to `60.3–77.9 ms` |
| Duplicate Railway Deployment (`resilient-reflection`) | Auto-deployed & crashed (`P1012`), causing red X on GitHub commits | GitHub source disconnected (`source.repo: null`); project preserved untouched | Single simulator & green GitHub deploy status | **PASS** | `railway api` confirmed `resilient-reflection` `source.repo: null`; `gh api commits/25ef202/status` = `success` (`total_count: 1`: `caring-vision - krikbuzz-live`) |
| Local DB Integration Tests | Skipped locally (`192.168.29.1` DNS refused Neon) | Full suite executes & passes locally against isolated `PGlite` Postgres | Reproducible local integration tests | **PASS** | `npm run test:integration` -> `1 passed` (`apiAndWs.test.ts` 0 unhandled errors) |
| Hosting Through Jan 31, 2027 | Trial / Free tier risk unquantified | Quantified exact Railway (`trial`, `30` days left, `$5` credit, `$0.0126` used) & Neon (`35.15 MB`, `2725s` compute, `100 CU-h/mo` free cap) | Continuous availability through Jan 31, 2027 | **FAIL (Free Tier Cap)** | Railway 30-day trial ends ~Jan 23, 2027; 24/7 2s simulator uses ~180 CU-hrs/mo & ~760–950 MB/38d (>100 CU-hr & 512 MB Neon Free limits) |

---

## 2. Requirement-by-Requirement Audit (PASS / FAIL / NOT VERIFIED)

| Requirement | Status | Source Files | Actual Verification & Evidence |
|---|---|---|---|
| `GET /api/health` (`{ status: "ok" }`) | **PASS** | `backend/src/controllers/matchController.ts` | Live HTTPS check returned `200 { "status": "ok", "database": "connected" }` + latency/AI telemetry. |
| `POST /api/auth/signup` (fan-only, bcrypt, JWT) | **PASS** | `backend/src/controllers/authController.ts` | Live & PGlite tests confirmed `role: "fan"` enforcement even when `role: "admin"` is submitted; duplicate email `409`. |
| `POST /api/auth/login` & credential checks | **PASS** | `backend/src/controllers/authController.ts` | Live & PGlite tests returned `200` on valid credentials, `401` on bad password. |
| Server-side RBAC (`POST /api/matches/:id/simulate`) | **PASS** | `backend/src/middleware/auth.ts` | Live & PGlite tests returned `401` invalid JWT, `403` fan token, `200` admin token. |
| `GET /api/matches` & `GET /api/matches/:id/balls?since=` | **PASS** | `backend/src/controllers/matchController.ts`, `snapshotService.ts` | Returned `demo` match and ascending `seq` (`1581..1662`, `gaps: []`). |
| Always-live `demo` simulator (Hawks vs Blazers, T20 rules, cycle loop, monotonic `seq`) | **PASS** | `backend/src/simulator/matchSimulator.ts`, `cricketRules.ts`, `teams.ts` | `cricketRules.test.ts` (6/6 passed); live server advancing continuously across 10+ cycles (`seq > 2325`) with 1 replica. |
| Native WebSocket `/ws?matchId=demo&since=` + ordered reconnect replay + `<1s` latency | **PASS** | `backend/src/websocket/wsHub.ts`, `frontend/src/hooks/useMatchStream.ts` | 3 independent 50-client runs passed with `0` dups, `0` gaps, `10` reconnects/run (`minReplayedBalls: 2`), clock-adjusted median `123–141 ms`, max `138–857 ms`. |
| Predictions (`0-5`, `6-10`, `11+`), 1st-ball lock, concurrent dedup, auto-scoring, leaderboard | **PASS** | `backend/src/controllers/matchController.ts`, `matchSimulator.ts`, `PredictionPanel.tsx` | PGlite concurrent `Promise.all` (`201`+`409`) & 1st-ball lock passed; live auto-scoring verified (`cycle 10, inn 2, over 13 -> actualOverRuns: 12, pointsAwarded: 3, isScored: true`, leaderboard `rank: 7`). |
| Fan Chat persistence, rolling 5/10s rate limit (`429`), moderation (`422`) | **PASS** | `backend/src/middleware/rateLimit.ts`, `backend/src/ai/moderation.ts`, `FanChatPanel.tsx` | Live & PGlite verified `5x 201` -> `429`, abusive `422`, and live Gemini moderation (`gemini:gemini-3.5-flash-lite`). |
| Gemini AI Commentary, Ask the Match, Moderation & Innings Summary | **PASS** | `backend/src/ai/provider.ts`, `commentary.ts`, `askMatch.ts`, `moderation.ts`, `inningsSummary.ts` | Live Gemini execution verified across all 4 surfaces; primary `gemini-3.6-flash` free-tier `429` automatically fails over to `gemini-3.5-flash-lite` / `gemini-flash-lite-latest` while keeping `source` metadata honest. |
| Grounded Ask the Match & refusal of unsupported questions | **PASS** | `backend/src/ai/askMatch.ts` | Unit tests, PGlite integration, Playwright E2E, and live API confirmed DB-computed stats (`source: "ai"`) and exact refusal `"I can only answer questions supported by the available data for this match."`. |
| Responsive UI & zero horizontal overflow (`320px`–`1920px`) | **PASS** | `frontend/src/`, `frontend/tests/e2e.spec.ts` | Playwright passed (`14.7s`) across all 7 breakpoints with `0` horizontal overflow and `0` console errors. |
| Offline PWA (manifest, icons, SW, offline scorecard) | **PASS** | `frontend/public/sw.js`, `manifest.webmanifest`, `useMatchStream.ts` | Verified in Playwright under `setOffline(true)` (`"Offline mode active"` banner + cached `/scorecard` render). |
| Voice Ask the Match (`SpeechRecognition`) | **NOT VERIFIED in Headless Mic** | `frontend/src/components/AskMatchPanel.tsx` | Implemented with text fallback; interactive microphone audio capture not exercised in headless Chromium. |
| Wicket Web Push Notifications | **NOT VERIFIED End-to-End** | `backend/src/services/pushService.ts`, `ProfilePage.tsx` | VAPID endpoint & SW push handler implemented; browser push delivery requires interactive Notification permission. |
| Redis Multi-Instance Pub/Sub & Lock | **NOT VERIFIED Multi-Instance** | `backend/src/config/redis.ts` | Implemented with graceful fallback; `REDIS_URL` is not provisioned on `caring-vision`, so single-instance mode is active. |
| Continuous Free-Tier Hosting Through Jan 31, 2027 | **FAIL (Requires Plan/Quota Choice)** | — | Railway Trial (`30` days remaining, ends ~Jan 23, 2027) and Neon Free (`100 CU-h/mo`, `512 MB` storage) cannot sustain 38 days of 24/7 2s writes without plan upgrade or retention pruning. |

---

## 3. Hosting Sustainability & Cost Estimate Through January 31, 2027

### Current Measured Usage (2026-12-24)
- **Railway (`santu9398's Projects`):** Plan `HOBBY` (`isTrialing: true`, `trialDaysRemaining: 30`, `creditBalance: $5.00`, `currentUsage: $0.0126`, ~`$0.07–$0.10/day` -> ~`$2.10–$3.00/month`).
- **Neon (`jolly-glitter-66906750`, `aws-ap-southeast-1`):** `logical_size: 35.15 MB`, `data_transfer_bytes: 43.52 MB`, `compute_time_seconds: 2,725s` across `10,132s` active time (~`0.27` average CU while active).
- **Gemini API:** `gemini-3.6-flash` hits free-tier `429` quota under repeated calls; `5-ball` batching (`minAiBatchIntervalMs = 8500ms`) + `gemini-3.5-flash-lite` / `gemini-flash-lite-latest` fallback reduces daily commentary requests from `43,200/day` down to `~8,640/day` (and free-tier RPD exhaustion gracefully switches to grounded deterministic fallback).

### Projected Usage Through January 31, 2027 (~38 Days)
- **Database rows:** `43,200 balls/day × 38 days ≈ 1,641,600 rows` (~`750–950 MB` logical storage with indexes & commentary) — exceeds Neon Free's `512 MB` storage cap unless historical cycles older than e.g. 7 days are archived/pruned (while keeping replay history intact).
- **Neon Compute:** 24/7 2s writes keep compute awake `~720 hrs/month × 0.25 CU = 180 CU-hours/month` (exceeds Neon Free `100 CU-hours/month`).
- **Railway Hosting:** 30-day trial expires ~**January 23, 2027**, 8 days before **January 31, 2027**.

### Free Alternatives & Estimated Paid Expenditure (No Paid Services Activated)
- **Free Alternative:** **Koyeb / Render Free Web Service** (note: Render Free sleeps after 15m idle, violating the 24/7 simulator requirement without an external keepalive, and Fly.io/Oracle Always Free VM requires a card) + **Supabase Free** (`500 MB` Postgres, no CU-hour suspension, though `43,200/day` needs periodic old-cycle pruning to stay under `500 MB`).
- **Recommended Low-Cost Paid Setup (if staying on Railway + Neon through Jan 31, 2027):**
  - **Railway Hobby Plan:** **$5.00/month** (includes $5 monthly usage credit; current container burns ~`$2.50/month`, so **$5/month total** covers Jan 2027).
  - **Neon Launch Plan:** Usage-based, **$0 minimum/month** (~`$0.106/CU-hour` after free tier / ~$8–$12/month for continuous 0.25 CU + `$0.35/GB-month` storage ≈ **~$9–$13/month**).
  - **Total estimated cost to guarantee uninterrupted 24/7 uptime through Jan 31, 2027:** **~$14–$18/month** (with user approval before enabling any billing).

---

## 4. Honest Assessment Score Summary

| Category | Max | Verified Score | Notes |
|---|---:|---:|---|
| Authentication and roles | 10 | 10 | All auth & RBAC checks passed (PGlite + live prod) |
| Live feed and data model | 12 | 12 | Zero gaps across 2300+ deliveries, 10+ cycles, 1 replica |
| Realtime WebSockets | 20 | 20 | 3x 50-client runs `<1s` clock-adjusted (`123–141 ms` med, `138–857 ms` max), `0` dups, `0` gaps, `10` reconnects/run |
| Predictions and leaderboard | 15 | 15 | Concurrent race, 1st-ball lock, auto-scoring (`10/3/0`), and leaderboard verified live & locally |
| Fan chat | 10 | 10 | Persistence, `429` rate limit, `422` moderation & Gemini moderation verified |
| AI features | 18 | 17 | Live Gemini execution verified across Commentary, Ask, Moderation & Innings Summary; free-tier `429` fallback to `3.5-flash-lite` / deterministic |
| Engineering quality | 15 | 15 | Clean build, unit + PGlite integration + Playwright E2E, green GitHub deploy status, zero secrets, full docs |
| Bonus features | 30 | 12 | Offline PWA verified end-to-end + AI 3-highlight Innings Summary verified live (`source: "ai"`); Voice, Push & Redis implemented |
| **Total** | **130** | **111** | Strictly grounded in verified execution & observed evidence |
