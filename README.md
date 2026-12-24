# Krikbuzz Live — AI-Powered Cricket Match Centre

A real-time cricket match centre with live scores, ball-by-ball commentary, AI-powered match intelligence, over-run predictions, competitive leaderboards, moderated fan chat, and offline PWA support.

- **GitHub Repository:** https://github.com/Santu9398/krikbuzz-live
- **Live Application URL:** https://krikbuzz-live-production-d853c464.up.railway.app

---

## Screenshots

### Desktop Home & Live Scoreboard
![Desktop Home](docs/home-desktop.png)

### Mobile Live Match Centre (390px)
![Mobile Live Match Centre](docs/live-mobile.png)

---

## Key Features & Verified Status
- **Always-Live Cricket Simulator (`demo`):** **Live & Verified** — T20 match between **Hyderabad Hawks** and **Bengaluru Blazers** generating deliveries every 2s, persisting to Neon PostgreSQL (`aws-ap-southeast-1`), tracking legal/wide/no-ball/free-hit/wickets/chases, and looping cycles continuously without resetting `seq`.
- **Native WebSocket Streaming (`ws`):** **Live & Verified (`<1s` Latency)** — Colocated in Railway Singapore (`asia-southeast1-eqsg3a`) next to Neon (`aws-ap-southeast-1`); `/ws?matchId=demo&since=<seq>` with exponential-backoff reconnection, coalesced sequence gap replay, deduplication, heartbeat ping/pong, and 2MB backpressure guard. Across 3 independent 50-client runs: `123–141 ms` clock-adjusted median latency, `138–857 ms` max, `0` duplicates, `0` out-of-order.
- **Over Predictions & Live Leaderboard:** **Live & Verified** — `0-5`, `6-10`, `11+` run buckets locked at the first delivery of each over (including extras), idempotent automatic scoring (`10` exact / `3` adjacent / `0` otherwise), and real-time rank broadcasts.
- **Moderated Fan Chat:** **Live & Verified** — Persistent match chat with 5 messages / 10s rolling window rate limiting (`HTTP 429`) and multi-language (English, Hindi, Telugu) + Gemini AI moderation (`HTTP 422`).
- **Real Gemini AI Integration:** **Live & Verified** — Configured via `GEMINI_API_KEY` and `GEMINI_MODEL` (`gemini-3.6-flash` primary with per-model cooldown fallback to `gemini-3.5-flash-lite` and `gemini-flash-lite-latest`), 5-ball batched asynchronous commentary (`CommentaryQueue`), grounded **Ask the Match** backed by PostgreSQL queries & TypeScript math (refuses unsupported queries), and 3-highlight AI innings summaries.
- **Bonus Features:**
  - Offline PWA (`frontend/public/sw.js`, `manifest.webmanifest`, `localStorage` offline scorecard cache) — **Verified**.
  - Voice Ask the Match (`SpeechRecognition` + text fallback) — **Implemented**.
  - Wicket Web Push Notifications (`web-push` VAPID endpoints + service worker push handler) — **Implemented**.
  - Redis Pub/Sub & distributed lock (`REDIS_URL` optional, single-instance mode active) — **Implemented**.

---

## Technology Stack
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS, React Router, TanStack Query, Lucide React, Recharts
- **Backend:** Node.js, Express, TypeScript, Native WebSockets (`ws`), Zod, Helmet, JWT, bcryptjs
- **Database:** Neon PostgreSQL (`jolly-glitter-66906750`, `aws-ap-southeast-1`), Prisma ORM 6
- **AI:** Google Gemini API (`gemini-3.6-flash` primary, `gemini-3.5-flash-lite` / `gemini-flash-lite-latest` fallback) with grounded deterministic fallback
- **Testing:** Vitest, Supertest, `@electric-sql/pglite` + `@electric-sql/pglite-socket`, Playwright, 50-client WebSocket load script

---

## Setup & Local Commands
```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see .env.example)
neon env pull

# 3. Generate Prisma client, apply migrations, seed demo data
npm run db:generate
npm run db:migrate:deploy
npm run db:seed

# 4. Run development servers (API + Vite)
npm run dev

# 5. Build and run single-origin production server
npm run build
npm start
```

### Safe Demo Fan Account
- **Email:** `fan@krikbuzz.live`
- **Password:** `FanPassword123!`
*(Protected administrator credentials are stored only in private environment variables and never exposed in public documentation.)*

### Testing Commands
```bash
npm test                  # Vitest unit tests (11/11 passed)
npm run test:integration  # API + Prisma + WS integration test against isolated PGlite Postgres
npm run test:load         # 50-client WebSocket latency & reconnect replay benchmark
npm run test:e2e          # Playwright responsive, UI & Offline PWA end-to-end tests
```

## AI Usage Disclosure
See [AI_USAGE.md](AI_USAGE.md).
