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

### Webhook delivery flow

```mermaid
flowchart LR
    Sender[Webhook sender] -->|HTTPS webhook| API[Express API<br/>Render]
    Browser[React dashboard<br/>Vercel] <-->|REST API| API
    API -->|save events and deliveries| Mongo[(MongoDB Atlas)]
    API -->|enqueue delivery| Redis[(Redis + BullMQ)]
    Redis --> Worker[Delivery worker<br/>same Render service]
    Worker -->|signed HTTP request| Destination[Destination API]
    Worker -->|save attempts and results| Mongo
    API -->|Socket.IO live updates| Browser
```

The API validates incoming webhooks, stores event and delivery records, then queues delivery work. The worker sends requests to configured destinations, retries transient failures, and records each attempt. The dashboard reads persisted data through the API and receives live updates over Socket.IO. In the free Render demo, the API and worker run as two processes in one web service; MongoDB Atlas and managed Redis are separate services.

### Code organization

The API, worker, frontend, and shared models live in an npm workspace:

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

The project includes API, worker, and frontend test suites. The checks run for this review passed: **29 tests**, lint, and the production frontend build. Vite reports a large JavaScript chunk advisory during the successful build.

```sh
npm run lint
npm test
npm run build
```

Walkthrough for failure → retry → DLQ → AI → replay: [docs/testing.md](docs/testing.md)

---

## Deploy (Render + Vercel)

The Vite frontend runs on Vercel. For the free Render demo, one free web service runs the Express API and BullMQ worker together; MongoDB Atlas and managed Redis remain external dependencies.

Live app: [Frontend](https://relayopsai-nine.vercel.app) · [API health](https://relayops-api-6a9k.onrender.com/health/live)

### 1. Prepare MongoDB and Redis

Create a MongoDB Atlas database and a managed Redis instance (for example Upstash). Add Render's outbound IP access to MongoDB Atlas. If your Atlas setup requires a broad allowlist, use `0.0.0.0/0` only for this demo and use strong database credentials.

Copy the MongoDB URI and Redis TLS URI (`rediss://...`) for Render. Do not commit these values or put them in Vercel.

Generate separate JWT secrets and a 32-byte encryption key:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the first two outputs for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`, and the third for `ENCRYPTION_KEY`. Keep the encryption key unchanged after saving integration secrets.

### 2. Deploy the free Render API and worker

The root [render.yaml](render.yaml) defines one Docker web service on Render's free plan. The container starts the API and worker under a small supervisor so either process stopping also stops the service.

In Render, create a **Blueprint** from this GitHub repository and its `main` branch. Set the requested environment values in Render:

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Atlas connection string |
| `REDIS_URL` | Managed Redis `rediss://...` URL |
| `JWT_ACCESS_SECRET` | First generated JWT secret |
| `JWT_REFRESH_SECRET` | Second generated JWT secret |
| `ENCRYPTION_KEY` | Generated 32-byte key |
| `CLIENT_URL` | Exact Vercel origin, for example `https://relayopsai-nine.vercel.app` |
| `WORKER_CONCURRENCY` | `2` (set by the Blueprint) |
| `GEMINI_API_KEY` | Optional |

The Blueprint also sets `NODE_ENV=production`, `HOST=0.0.0.0`, and `ALLOW_PRIVATE_DESTINATIONS=false`. After deployment, copy the service URL, such as `https://relayops-api.onrender.com`.

Check the API:

```sh
curl https://YOUR-API.onrender.com/health/live
curl https://YOUR-API.onrender.com/health/ready
```

Readiness should report MongoDB and Redis as up. Check Render logs for both `RelayOps AI API server listening` and `RelayOps AI Delivery Worker ready`.

### 3. Connect Vercel to Render

In Vercel, open the project's **Settings → Environment Variables** and add these for Production:

| Variable | Value |
| --- | --- |
| `VITE_API_URL` | `https://YOUR-API.onrender.com/api/v1` |
| `VITE_SOCKET_URL` | `https://YOUR-API.onrender.com` |

Redeploy Vercel because Vite embeds these values at build time. `CLIENT_URL` in Render must exactly match the deployed Vercel site origin or browser API and Socket.IO requests will be rejected by CORS.

### 4. Check the end-to-end workflow

1. Open the Vercel app and register a workspace.
2. Create an integration with a reachable public HTTPS destination. Private destinations are blocked in production.
3. Send a correctly signed webhook to `https://YOUR-API.onrender.com/api/v1/webhooks/:integrationId`.
4. Confirm the event and delivery appear in the dashboard and update without refreshing.
5. Review worker logs and delivery attempts for success or retry behavior.

### Free-tier limitations

Render free web services spin down after 15 minutes without inbound traffic and can take about a minute to wake. Because the API and worker share that service, job processing pauses while it is asleep and resumes after wake-up. This is suitable for an assessment demo, but it does not provide an always-on worker or production uptime. WebSockets and realtime updates are available while the service is awake. See [Render's free service limits](https://render.com/docs/free).
## Environment variables

See [.env.example](.env.example) for the full list. Production must set `MONGODB_URI`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, and `CLIENT_URL`. `GEMINI_API_KEY` is optional.

---

## Screenshots

Screenshots follow the user workflow. Event and delivery examples come from the seeded demo data; the HTTP 500 is simulated. The seeded localhost integrations were not replayed.

### 1. Login

![RelayOps AI login page](screenshots/01-login.png)

### 2. Overview dashboard

![Workspace overview dashboard](screenshots/02-overview-dashboard.png)

### 3. Integrations

![Configured integrations](screenshots/03-integrations.png)

### 4. Events

![Event explorer](screenshots/04-events-list.png)

### 5. Deliveries

![Delivery queue and statuses](screenshots/05-deliveries.png)

### 6. AI assistant

![AI assistant prompt screen](screenshots/06-ai-assistant-prompt.png)

### 7. Audit logs

![Organization audit log](screenshots/07-audit-logs.png)

### 8. Organization settings

![Organization settings and members](screenshots/08-settings.png)

### 9. Event details

![Dead-letter event summary and payload](screenshots/09-event-details.png)

### 10. Delivery attempt

![Simulated HTTP 500 delivery attempt](screenshots/10-delivery-attempt.png)

### 11. AI root-cause analysis

![AI analysis of the simulated delivery failure](screenshots/11-ai-root-cause-analysis.png)

### 12. Capture fragment

The final file is a 20 × 30 px partial capture, so it is linked rather than displayed as an app screenshot: [view capture fragment](screenshots/12-capture-fragment-20x30.png).

## Code0

Code0 assisted with four parts of the work: React frontend development, application workflow review, Vercel deployment setup, and project documentation. The full activity log and the checks performed are in [docs/code0-usage.md](docs/code0-usage.md).

| # | Activity | How Code0 helped | What I verified | Outcome |
| --- | --- | --- | --- | --- |
| 1 | React frontend development | Assisted with frontend components and workflows. | Checked the deployed login, overview, integrations, events, deliveries, and AI screens. | Main frontend screens load on Vercel. |
| 2 | Workflow testing | Assisted with reviewing app flows and debugging. | Checked API liveness/readiness and AI analysis of a seeded failure. | API, MongoDB, and Redis reported healthy; demo screens loaded. |
| 3 | Vercel deployment | Assisted with deployment and frontend environment setup. | Checked Production deployment status and Render health endpoints. | Frontend deployed at [relayopsai-nine.vercel.app](https://relayopsai-nine.vercel.app). |
| 4 | Documentation | Assisted with organizing and writing project documentation. | Checked setup commands, deployment settings, and screenshot links. | README and Code0 activity log updated. |

## Known limitations

- The free Render service can sleep after inactivity, so the first request after a quiet period may take longer while it wakes.

---

## License

Private assessment project.
