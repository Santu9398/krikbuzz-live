# Krikbuzz Live — AI-Powered Cricket Match Centre

A real-time cricket match centre with live scores, ball-by-ball commentary, AI-powered match intelligence, over-run predictions, competitive leaderboards, moderated fan chat, and offline PWA support.

- **GitHub Repository:** https://github.com/Santu9398/krikbuzz-live
- **Live Application URL:** *Pending Railway authentication & deployment (service `krikbuzz-live` in `caring-vision`)*

---

## Key Features
- **Always-Live Cricket Simulator (`demo`):** T20 match between **Hyderabad Hawks** and **Bengaluru Blazers** generating deliveries every 2 seconds with wides, no-balls, free hits, strike rotation, wickets, run chases, ties, and automatic cycle looping without resetting sequence numbers.
- **Native WebSocket Streaming (`ws`):** `/ws?matchId=demo&since=<seq>` with exponential-backoff reconnection, sequence gap replay, buffer deduplication, heartbeat ping/pong, and backpressure protection.
- **Over Predictions & Live Leaderboard:** `0-5`, `6-10`, `11+` run buckets locked at the first delivery of each over (including extras), idempotent automatic scoring (`10` exact / `3` adjacent / `0` otherwise), and real-time rank updates.
- **Moderated Fan Chat:** Persistent match chat with 5 messages / 10s rolling window rate limiting (`HTTP 429`) and multi-language (English, Hindi, Telugu) + AI moderation (`HTTP 422`).
- **Grounded AI Intelligence:**
  - Non-blocking async commentary queue with Gemini API + explicit deterministic fallback.
  - **Ask the Match** backed strictly by verified PostgreSQL queries and TypeScript calculations (refuses unsupported queries).
  - **3-Highlight Innings Summary** generated at innings end.
- **Bonus Features:** Redis Pub/Sub & distributed simulator lock (`REDIS_URL` optional), Offline PWA (`sw.js` + cached scorecard), Voice Ask the Match (`SpeechRecognition` + text fallback), and Wicket Web Push Notifications.

---

## Technology Stack
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS, React Router, TanStack Query, Lucide React, Recharts
- **Backend:** Node.js, Express, TypeScript, Native WebSockets (`ws`), Zod, Helmet, JWT, bcryptjs
- **Database:** Neon PostgreSQL (`jolly-glitter-66906750`), Prisma ORM 6
- **AI:** Google Gemini API (`gemini-2.0-flash`) with grounded deterministic fallback
- **Testing:** Vitest, Supertest, Playwright, custom 50-client WebSocket load script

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

### Demo Fan Account
- **Email:** `fan@krikbuzz.live`
- **Password:** `FanPassword123!`
*(Protected administrator credentials are stored only in private environment variables and never exposed in public documentation.)*

### Testing Commands
```bash
npm test                  # Vitest unit tests (cricket rules, scoring, AI grounding)
npm run test:integration  # API + DB + WebSocket replay integration tests
npm run test:load         # 50-client WebSocket latency & reconnect replay benchmark
npm run test:e2e          # Playwright responsive & UI end-to-end tests
```

## AI Usage Disclosure
AI coding assistance was used for monorepo scaffolding, UI design, documentation, and test authoring; all cricket rules, database constraints, and build/test checks were verified directly. See [AI_USAGE.md](AI_USAGE.md).
