# Krikbuzz Live — REST & WebSocket API Reference

Base URL: same origin (e.g., `http://localhost:3001` in local production or your Railway HTTPS domain).

## 1. Health
### `GET /api/health`
Response (`200`):
```json
{
  "status": "ok",
  "database": "connected",
  "redis": "single-instance",
  "wsClients": 1,
  "timestamp": "2026-12-24T06:30:00.000Z"
}
```

## 2. Authentication
### `POST /api/auth/signup`
Creates a `fan` account (server ignores any client-supplied role).
```json
{
  "email": "fan@example.com",
  "password": "ExamplePassword123!",
  "name": "Santhosh"
}
```
Response (`201`): `{ "token": "...", "user": { "id": "...", "name": "Santhosh", "email": "fan@example.com", "role": "fan" } }`

### `POST /api/auth/login`
```json
{
  "email": "fan@example.com",
  "password": "ExamplePassword123!"
}
```
Response (`200`): `{ "token": "...", "user": { "id": "...", "name": "...", "email": "...", "role": "fan", "totalPoints": 0 } }`

### `GET /api/auth/me`
Header: `Authorization: Bearer <token>` -> returns current user profile and counts.

## 3. Matches & Deliveries
### `GET /api/matches`
Returns `{ "matches": [MatchSnapshot] }`.

### `GET /api/matches/:id`
Returns `{ "match": MatchSnapshot }`.

### `GET /api/matches/:id/balls?since=<seq>`
Returns all committed deliveries strictly after `since` in ascending `seq` order:
```json
{ "balls": [ ... ] }
```

## 4. Predictions & Leaderboard
### `POST /api/matches/:id/predictions` (Authenticated)
```json
{ "innings": 1, "over": 5, "bucket": "6-10" }
```
Allowed `bucket` values: `"0-5"`, `"6-10"`, `"11+"`. Returns `201`, or `409` if duplicate or over already started/completed.

### `GET /api/matches/:id/predictions/me` (Authenticated)
Returns `{ "predictions": [...] }`.

### `GET /api/matches/:id/leaderboard`
Returns `{ "leaderboard": [...], "entries": [...], "currentUserRank": ... }`.

## 5. Fan Chat, Commentary & Grounded AI
### `GET /api/matches/:id/chat`
Returns `{ "messages": [...] }`.

### `POST /api/matches/:id/chat` (Authenticated)
```json
{ "text": "Fantastic boundary!" }
```
- `201`: message saved and broadcast over WebSocket.
- `422`: rejected by moderation (abusive, offensive, or spam).
- `429`: exceeded 5 messages per rolling 10-second window.

### `GET /api/matches/:id/commentary`
Returns `{ "commentary": [...] }`.

### `POST /api/matches/:id/ask`
```json
{ "question": "Who is the top scorer?" }
```
Response (`200`): `{ "answer": "...", "supported": true, "intent": "top_scorer", "source": "fallback" }`  
Unsupported questions return `{ "answer": "I can only answer questions supported by the available data for this match.", "supported": false }`.

## 6. Admin Simulation Control
### `POST /api/matches/:id/simulate` (Admin `Authorization: Bearer <token>`)
```json
{ "action": "step" }
```
Supported actions: `"step"`, `"pause"`, `"resume"`, `"restart_cycle"`, `"trigger_wicket"`, `"status"`. Returns `403` for non-admin users.

## 7. WebSocket Feed
### `WS /ws?matchId=demo&since=0`
Emits JSON events:
- `ball`: `{ "type": "ball", "seq": 1, "matchId": "demo", "ball": {...}, "snapshot": {...} }`
- `commentary`: `{ "type": "commentary", "seq": 1, "matchId": "demo", "commentary": {...} }`
- `chat`: `{ "type": "chat", "matchId": "demo", "message": {...} }`
- `leaderboard`: `{ "type": "leaderboard", "matchId": "demo", "entries": [...] }`
- `prediction_result`, `innings_end`, `match_end`, `match_start`, `replay_complete`
