# RelayOps AI

API integration reliability and observability platform.

RelayOps AI helps teams ingest signed webhooks, deliver them to destination APIs with retries, and inspect failures from a single dashboard. When a payment, inventory, or CRM destination returns `500`, `429`, or times out, events are stored, retried with backoff, moved to a dead-letter queue if needed, and can be replayed without losing history.

---

## Features

- **Authentication & RBAC** — Register/login, JWT access tokens, rotating refresh tokens, bcrypt passwords, organizations, and roles (`OWNER`, `ADMIN`, `DEVELOPER`, `VIEWER`). Data is scoped by `organizationId`.
- **Integration hub** — Configure `STRIPE`, `SHOPIFY`, `CRM`, `INVENTORY`, or custom `REST_API` destinations, HMAC signing secrets, retry policy, circuit breaker, and connectivity tests.
- **Webhook ingestion** — `POST /api/v1/webhooks/:integrationId` with raw-body HMAC-SHA256 verification, payload validation, idempotency, transactional outbox, and `202 Accepted`.
- **Delivery worker** — BullMQ worker with exponential backoff, `Retry-After` for `429`, SSRF checks, circuit breaker, dead-letter queue, and immutable attempt history.
- **Event explorer & replay** — Search events and deliveries, inspect JSON payloads, view attempt timelines, and replay failed events.
- **AI debugging assistant** — Optional Google Gemini analysis of delivery failures, with a deterministic fallback when the API key is missing or the model is unavailable.
- **Dashboard & realtime** — Delivery metrics, Recharts trends, integration health, and Socket.IO updates.
- **Operations** — Audit logs, Helmet, Redis rate limiting, structured logs, `/health/live` and `/health/ready`, graceful shutdown.

---

## Tech stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 18, Vite 6, Tailwind CSS, TanStack Query, Axios, Recharts, React Router, Socket.IO Client |
| API | Node.js, Express, Mongoose, Zod, JWT, bcryptjs, Helmet, Pino, Socket.IO |
| Worker | BullMQ, ioredis |
| Data | MongoDB, Redis |
| AI | Google Gemini (`gemini-3.5-flash`), heuristic fallback |
| Tooling | Docker Compose, Jest, Supertest, Vitest, ESLint, Prettier, GitHub Actions |

---

## Architecture

```text
Browser (React / Vercel)
        |
        | HTTPS + Socket.IO
        v
Express API (Render web service)
   |            |            |
   v            v            v
MongoDB      Redis       Socket.IO
Atlas        (queue,        ^
             cache,         |
             pub/sub)       |
                |           |
                v           |
         BullMQ Worker (Render worker)
                |
                v
         Destination API
```

API, worker, and shared models live in an npm workspace:

```text
apps/api          REST API, Socket.IO, outbox dispatcher
apps/worker       BullMQ delivery worker
apps/frontend     React console
packages/shared   Models, crypto, SSRF guard, redaction
```

Full design notes: [docs/architecture.md](docs/architecture.md)  
API reference: [docs/api-documentation.md](docs/api-documentation.md)  
Postman collection: [docs/postman/RelayOpsAI.postman_collection.json](docs/postman/RelayOpsAI.postman_collection.json)

---

## Local setup

**Requirements:** Node.js 20+, MongoDB, Redis.

```sh
cp .env.example .env
npm install
npm run seed
```

Run each process in its own terminal:

```sh
npm run dev:api
npm run dev:worker
npm run dev:frontend
npm run mock-receiver
```

Open [http://localhost:3000](http://localhost:3000).

Demo login after seed:

- Email: `demo@relayops.dev`
- Password: `Password123!`

### Docker Compose

```sh
cp .env.example .env
docker compose up --build -d
docker compose exec api npm run seed --workspace @relayops/api
```

Frontend: [http://localhost:3000](http://localhost:3000)

---

## Tests

```sh
npm run lint
npm test
npm run build
```

Walkthrough for failure → retry → DLQ → AI → replay: [docs/testing.md](docs/testing.md)

---

## Deploy (Render + Vercel)

The frontend is a static Vite app. The API and worker are long-running Node processes that need MongoDB and Redis. That split maps cleanly to **Vercel (frontend)** and **Render (API + worker)**.

### 1. Managed data stores

Create these first (free tiers are enough for the demo):

1. **MongoDB Atlas** — cluster, database user, network access `0.0.0.0/0` (or Render outbound IPs). Copy the `mongodb+srv://...` URI.
2. **Upstash Redis** (or Redis Cloud) — copy the `rediss://...` URL. Redis is required for queues, rate limits, and realtime.

Generate secrets:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Run that three times for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `ENCRYPTION_KEY` (use 64 hex characters for the encryption key).

### 2. Render — API

1. New **Web Service**, connect this GitHub repo.
2. Runtime: **Docker**
3. Dockerfile path: `apps/api/Dockerfile`
4. Docker build context: repository root (`.`)
5. Health check path: `/health/live`

Environment variables:

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `MONGODB_URI` | Atlas URI |
| `REDIS_URL` | Upstash `rediss://...` URI |
| `JWT_ACCESS_SECRET` | random secret |
| `JWT_REFRESH_SECRET` | random secret |
| `ENCRYPTION_KEY` | 32-byte / 64-hex secret |
| `CLIENT_URL` | `https://YOUR-APP.vercel.app` (comma-separated if you have preview URLs) |
| `GEMINI_API_KEY` | optional |
| `GEMINI_MODEL` | `gemini-3.5-flash` |
| `ALLOW_PRIVATE_DESTINATIONS` | `false` |

Do **not** hardcode `PORT`. Render injects it; the API already listens on `process.env.PORT`.

After the first deploy, note the public URL, for example `https://relayops-api.onrender.com`.

Confirm:

```sh
curl https://YOUR-API.onrender.com/health/live
curl https://YOUR-API.onrender.com/health/ready
```

Ready should show `mongodb: up` and `redis: up`.

### 3. Render — worker

1. New **Background Worker**, same repo.
2. Runtime: **Docker**
3. Dockerfile path: `apps/worker/Dockerfile`
4. Docker build context: `.`

Environment variables:

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | same Atlas URI |
| `REDIS_URL` | same Redis URI |
| `ENCRYPTION_KEY` | **same** key as the API |
| `WORKER_CONCURRENCY` | `5` |
| `ALLOW_PRIVATE_DESTINATIONS` | `false` |

The worker must share MongoDB, Redis, and `ENCRYPTION_KEY` with the API or deliveries will not run.

You can also apply [render.yaml](render.yaml) from the Render Blueprint flow; fill in the `sync: false` secrets in the dashboard.

### 4. Seed production data (optional)

From a machine that can reach Atlas:

```sh
# Use the production MONGODB_URI / ENCRYPTION_KEY / JWT secrets in .env
npm run seed
```

This prints the demo user and integration signing secrets. Do not seed if you want an empty production database.

### 5. Vercel — frontend

1. Import the GitHub repo into Vercel.
2. Leave the **Root Directory** as the repository root (uses [vercel.json](vercel.json)).
3. Framework: Vite (detected).
4. Add environment variables, then deploy:

| Key | Value |
| --- | --- |
| `VITE_API_URL` | `https://YOUR-API.onrender.com/api/v1` |
| `VITE_SOCKET_URL` | `https://YOUR-API.onrender.com` |

Vite inlines these at **build** time. If you change them, trigger a new Vercel deployment.

5. Copy the Vercel URL back into Render `CLIENT_URL` and redeploy the API if you had not set it yet. CORS and Socket.IO reject unknown origins.

### 6. First login after deploy

1. Open the Vercel URL.
2. Register a workspace, or sign in with the seeded demo user.
3. Create an integration with a public `https://` destination (not localhost; SSRF protection blocks private IPs in production).
4. Send a signed webhook to `https://YOUR-API.onrender.com/api/v1/webhooks/:integrationId`.

Free Render web services spin down after idle time. The first request after idle can take 30–60 seconds.

---

## Environment variables

See [.env.example](.env.example) for the full list. Production must set `MONGODB_URI`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, and `CLIENT_URL`. `GEMINI_API_KEY` is optional.

---

## Screenshots

Add PNG files under `screenshots/` using these names so they render on GitHub:

| File | Screen |
| --- | --- |
| `screenshots/overview-dashboard.png` | Overview |
| `screenshots/integrations.png` | Integrations |
| `screenshots/event-details.png` | Event detail / replay |
| `screenshots/ai-assistant.png` | AI assistant |

![Overview](screenshots/overview-dashboard.png)
![Integrations](screenshots/integrations.png)
![Events](screenshots/event-details.png)
![AI assistant](screenshots/ai-assistant.png)

Live demo (fill in after deploy):

- Frontend: _Vercel URL_
- API: _Render URL_

---

## Code0

This internship assignment requires using the [Code0 VS Code Extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) during development.

The VS Code workspace recommends that extension in `.vscode/extensions.json`. Record 3–5 real sessions (prompt, what you kept, what you changed, and a screenshot) in [docs/code0-usage.md](docs/code0-usage.md), then copy a short summary into the table below before you submit the repository.

| # | Activity | How Code0 helped | What I verified | Outcome |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

---

## Known limitations

- Multiple API replicas should use a Socket.IO Redis adapter for sticky realtime fan-out.
- Standalone local MongoDB does not support multi-document transactions; the outbox falls back to sequential writes plus a sweeper. Atlas replica sets use transactions.
- `ALLOW_PRIVATE_DESTINATIONS` is for local mock receivers only. Keep it `false` in production.
- Gemini calls can take 15–30 seconds. Render HTTP timeouts may surface as a fallback analysis on the slowest requests.
- Third-party cookies can be blocked between Vercel and Render. Session refresh also sends the refresh token in the request body so login still survives that restriction.

---

## License

Private assessment project.
