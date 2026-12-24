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

## Key Features & Status
- **Always-Live Cricket Simulator (`demo`):** **Live & Verified** — T20 match between **Hyderabad Hawks** and **Bengaluru Blazers** generating deliveries every ~2s, persisting to Neon PostgreSQL, tracking legal/wide/no-ball/free-hit/wickets/chases, and looping cycles continuously without resetting `seq`.
- **Native WebSocket Streaming (`ws`):** **Live & Verified** — `/ws?matchId=demo&since=<seq>` with exponential-backoff reconnection, coalesced sequence gap replay, deduplication, heartbeat ping/pong, and 2MB backpressure guard.
- **Over Predictions & Live Leaderboard:** **Live & Verified** — `0-5`, `6-10`, `11+` run buckets locked at the first delivery of each over (including extras), idempotent automatic scoring (`10` exact / `3` adjacent / `0` otherwise), and real-time rank broadcasts.
- **Moderated Fan Chat:** **Live & Verified** — Persistent match chat with 5 messages / 10s rolling window rate limiting (`HTTP 429`) and multi-language (English, Hindi, Telugu) + AI moderation (`HTTP 422`).
- **Grounded AI Intelligence:** **Live & Verified (Deterministic Fallback Active; Gemini Ready)** — Non-blocking async commentary queue, grounded **Ask the Match** backed strictly by PostgreSQL queries & TypeScript math (refuses unsupported queries), and 3-highlight innings summaries. *(Add `GEMINI_API_KEY` in Railway environment variables to switch from deterministic fallback to live Gemini `gemini-2.0-flash` phrasing.)*
- **Bonus Features:**
  - Offline PWA (`frontend/public/sw.js`, `manifest.webmanifest`, `localStorage` offline scorecard cache) — **Implemented & Verified**.
  - Voice Ask the Match (`SpeechRecognition` + text fallback) — **Implemented**.
  - Wicket Web Push Notifications (`web-push` VAPID endpoints + service worker push handler) — **Implemented**.
  - Redis Pub/Sub & distributed lock (`REDIS_URL` optional, single-instance mode active) — **Implemented**.

---

## Technology Stack
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS, React Router, TanStack Query, Lucide React, Recharts
- **Backend:** Node.js, Express, TypeScript, Native WebSockets (`ws`), Zod, Helmet, JWT, bcryptjs
- **Database:** Neon PostgreSQL (`jolly-glitter-66906750`), Prisma ORM 6
- **AI:** Google Gemini API (`gemini-2.0-flash`) with grounded deterministic fallback
- **Testing:** Vitest, Supertest, Playwright, 50-client WebSocket load script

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
npm test                  # Vitest unit tests (10/10 passed)
npm run test:integration  # API + DB + WebSocket replay integration tests
npm run test:load         # 50-client WebSocket latency & reconnect replay benchmark
npm run test:e2e          # Playwright responsive & UI end-to-end tests
```

## AI Usage Disclosure
See [AI_USAGE.md](AI_USAGE.md).
