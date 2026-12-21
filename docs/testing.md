# Testing & Verification Guide

## Automated Test Suites

Run all workspace tests:
```sh
npm test
```

Individual suites:
- `npm run test:api` — Jest + Supertest API contract, auth, validation, and readiness tests (`apps/api/__tests__/api.test.js`)
- `npm run test:worker` — Jest unit tests for retry policy, exponential backoff with jitter, `Retry-After` parsing, circuit breaker transitions, AES-256-GCM encryption, HMAC-SHA256 verification, SSRF guard, and redaction (`apps/worker/__tests__/worker.test.js`)
- `npm run test:frontend` — Vitest + React Testing Library UI component and Login error-handling tests (`apps/frontend/src/__tests__/App.test.jsx`)

Linting and formatting:
```sh
npm run lint
npm run format:check
```

Production frontend build:
```sh
npm run build
```

## End-to-End Failure & Recovery Simulation

1. Start the full stack: `docker compose up --build -d`
2. Seed the demo workspace: `docker compose exec api npm run seed --workspace @relayops/api`
3. Start the mock destination receiver: `npm run mock-receiver`
4. Set destination to fail with HTTP 500:
   ```sh
   curl -X POST "http://127.0.0.1:4001/control?status=500"
   ```
5. Send a signed webhook using Postman (`docs/postman/RelayOpsAI.postman_collection.json`) or Node:
   - Observe automatic retry attempts with exponential backoff in **Events → Event Details**.
   - Observe the delivery moving to **DEAD_LETTER** after exhausting `maxAttempts`.
6. Click **Analyze with AI** on the failed event to inspect redacted root-cause analysis.
7. Restore the mock receiver to HTTP 200:
   ```sh
   curl -X POST "http://127.0.0.1:4001/control?status=200"
   ```
8. Click **Replay Event** and confirm the new delivery succeeds while the original failed attempt history remains intact.

## Known Limitations

- Multi-instance Socket.IO horizontal scaling requires adding `@socket.io/redis-adapter`. The current Redis Pub/Sub bridge propagates worker updates to a single API server instance or multiple API servers independently subscribed to `relayops:realtime`.
- Standalone local MongoDB does not support multi-document ACID transactions; the transactional outbox falls back to sequential writes + sweeper unless running on a MongoDB replica set (e.g. Atlas).
- `ALLOW_PRIVATE_DESTINATIONS=true` is enabled in local `docker-compose.yml` strictly for testing against `mock-receiver`; set it to `false` in production deployments.
- Email invitations do not send SMTP emails yet; new invited members receive a temporary password shown once to the Admin.

