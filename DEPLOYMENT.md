# Krikbuzz Live — Deployment Guide (Neon + Railway)

## 1. Architecture Summary
Krikbuzz Live deploys as a **single-origin Node.js service** via `Dockerfile`:
- Serves the Vite-built React PWA (`frontend/dist`)
- Serves Express REST APIs (`/api/*`)
- Upgrades native WebSocket connections (`/ws`)
- Runs the always-live cricket simulator (`demo`) continuously inside the Node process
- Runs `npx prisma migrate deploy --schema=backend/prisma/schema.prisma` before starting `node backend/dist/server.js`

## 2. Database (Neon PostgreSQL)
- Project ID: `jolly-glitter-66906750` (Organization: `org-delicate-bird-26163042`)
- Pooled URL (`DATABASE_URL`) is used at runtime by Prisma Client.
- Direct unpooled URL (`DATABASE_URL_UNPOOLED`) is used by `prisma migrate deploy`.

## 3. Required Railway Service Variables
Configure these in Railway (`caring-vision` -> `krikbuzz-live` -> `production`):
- `NODE_ENV=production`
- `DATABASE_URL` (Neon pooled connection string)
- `DATABASE_URL_UNPOOLED` (Neon direct connection string)
- `JWT_SECRET` (strong 64-char random secret)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (for protected admin provisioning on boot)
- `GEMINI_API_KEY` (optional; enables live Gemini commentary, moderation, and Ask phrasing)
- `GEMINI_MODEL=gemini-2.0-flash`
- `REDIS_URL` (optional; enables multi-instance Pub/Sub and distributed simulator locks)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (optional; enables persistent Web Push keys across restarts)

## 4. Docker Local Deployment
```bash
docker compose up --build
```
Access `http://localhost:3001`.
