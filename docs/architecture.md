# RelayOps AI — System Architecture

## Overview

RelayOps AI is structured as a **modular Express API + asynchronous BullMQ worker + React/Tailwind frontend** sharing domain models and security utilities via `@relayops/shared`. The API and worker are separate processes. In the free Render demo, they run together in one web service; MongoDB Atlas and managed Redis are external services.

```mermaid
flowchart LR
    Sender[Webhook sender] -->|HTTPS webhook| API[Express API]
    Browser[React dashboard] <-->|REST API| API
    API -->|persist event and delivery| Mongo[(MongoDB)]
    API -->|enqueue delivery| Redis[(Redis + BullMQ)]
    Redis --> Worker[Delivery worker]
    Worker -->|signed HTTP request| Destination[Destination API]
    Worker -->|persist attempts and status| Mongo
    API -->|Socket.IO updates| Browser
    API -.->|redacted diagnostics| Gemini[Gemini AI]
```

## Key Engineering Decisions

1. **Non-blocking ingestion**: `POST /api/v1/webhooks/:integrationId` verifies the HMAC-SHA256 signature against the exact raw body buffer, persists `Event`, `Delivery`, and `Outbox` records, attempts immediate BullMQ dispatch, and returns `202 Accepted` without waiting for destination HTTP calls.
2. **Durable idempotency**: A unique compound index `{ organizationId, integrationId, eventId }` on `Events` guarantees duplicate webhooks are safely acknowledged without creating duplicate deliveries.
3. **Transactional outbox with standalone fallback**: When MongoDB runs as a replica set (e.g., Atlas), event/delivery/outbox creation uses a multi-document ACID transaction. On standalone local MongoDB, it falls back to sequential durable writes plus the periodic outbox sweeper (`OUTBOX_POLL_INTERVAL_MS`).
4. **Separate worker process**: Delivery execution, retries, circuit breaking, and dead-letter routing live in `apps/worker`, isolating slow/failing external APIs from API latency.
5. **Retry classification**: Only transient failures (`429`, `408`, `5xx`, network/timeout) are retried using exponential backoff with jitter and `Retry-After` parsing. Permanent `4xx` errors and SSRF blocks terminate immediately as `FAILED`.
6. **Multi-tenant isolation**: Every domain document includes `organizationId`. Protected API queries and Socket.IO rooms (`org:<organizationId>`) strictly scope access to the authenticated user's membership.
7. **Graceful degradation**: If Gemini AI is unconfigured or unavailable, webhook delivery is unaffected and AI endpoints return a clearly labeled deterministic heuristic analysis. If Redis is temporarily unavailable, analytics bypass cache and rate limiting fails open without crashing ingestion.
8. **Secrets & SSRF defense**: Signing secrets and custom headers are encrypted at rest with AES-256-GCM. Signing secrets are returned once on creation/rotation. Destination URLs are validated for syntax and resolved DNS IPs (blocking loopback, private ranges, and cloud metadata IPs) both at save time and delivery time. Redirects are disabled (`redirect: 'manual'`).

## Database Collections & Indexes

| Collection | Purpose | Key Indexes |
| --- | --- | --- |
| `Users` | Accounts, hashed passwords, hashed rotating refresh tokens | `{ email: 1 }` (unique) |
| `Organizations` | Tenant workspace config & defaults | `{ slug: 1 }` (unique) |
| `Memberships` | User-to-organization RBAC roles | `{ organizationId: 1, userId: 1 }` (unique) |
| `Integrations` | Destination URLs, encrypted secrets, circuit breaker state | `{ organizationId: 1, name: 1 }` (unique) |
| `Events` | Immutable incoming webhook payloads | `{ organizationId: 1, integrationId: 1, eventId: 1 }` (unique), `{ organizationId: 1, createdAt: -1, _id: -1 }` |
| `Deliveries` | Individual delivery or replay operations | `{ organizationId: 1, eventRefId: 1, createdAt: -1 }`, `{ organizationId: 1, status: 1, createdAt: -1, _id: -1 }` |
| `DeliveryAttempts` | Immutable per-attempt HTTP logs | `{ deliveryId: 1, attemptNumber: 1 }` (unique) |
| `Outbox` | Durable pending dispatch records | `{ deliveryId: 1 }` (unique), `{ status: 1, createdAt: 1 }` |
| `AuditLogs` | Organization activity history | `{ organizationId: 1, createdAt: -1, _id: -1 }` |

## Production Scaling Notes

The current design supports horizontal scaling of stateless API instances and worker replicas when backed by managed MongoDB replica set (Atlas), managed Redis, and a Socket.IO Redis adapter (to add if running multiple API replicas behind a load balancer).

