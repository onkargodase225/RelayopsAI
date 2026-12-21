# RelayOps AI — REST API Documentation

Base URL: `/api/v1`

All successful responses follow:
```json
{
  "success": true,
  "message": "Operation summary",
  "data": {}
}
```

All error responses follow:
```json
{
  "success": false,
  "message": "Error summary",
  "requestId": "uuid",
  "errors": [{ "field": "destinationUrl", "message": "Invalid URL" }]
}
```

## Authentication & RBAC

Protected endpoints require `Authorization: Bearer <accessToken>`.

Role hierarchy: `VIEWER` < `DEVELOPER` < `ADMIN` < `OWNER`.

| Module | Method | Endpoint | Min Role | Description |
| --- | --- | --- | --- | --- |
| Health | GET | `/health/live` | Public | Process liveness probe |
| Health | GET | `/health/ready` | Public | MongoDB + Redis readiness probe |
| Auth | POST | `/auth/register` | Public | Register user + create organization (`OWNER`) |
| Auth | POST | `/auth/login` | Public | Authenticate & issue access/refresh tokens |
| Auth | POST | `/auth/refresh` | Public | Rotate refresh token and issue new access token |
| Auth | POST | `/auth/logout` | Public | Revoke refresh token and clear cookie |
| Auth | GET | `/auth/me` | Auth | Current user, organization, and role |
| Org | GET | `/organizations/current` | VIEWER | Current organization details |
| Org | PATCH | `/organizations/current` | ADMIN | Update organization name/settings |
| Org | GET | `/organizations/members` | VIEWER | List organization members |
| Org | POST | `/organizations/members` | ADMIN | Add/invite member with role |
| Org | PATCH | `/organizations/members/:memberId` | ADMIN | Change member role |
| Org | DELETE | `/organizations/members/:memberId` | ADMIN | Remove member |
| Integrations | GET | `/integrations` | VIEWER | List integrations with 24h stats |
| Integrations | POST | `/integrations` | DEVELOPER | Create integration (returns signing secret once) |
| Integrations | GET | `/integrations/:id` | VIEWER | Integration details & metrics |
| Integrations | PATCH | `/integrations/:id` | DEVELOPER | Update config or enable/disable |
| Integrations | POST | `/integrations/:id/rotate-secret` | ADMIN | Rotate HMAC signing secret |
| Integrations | POST | `/integrations/:id/test` | DEVELOPER | Enqueue `relayops.ping` test webhook |
| Integrations | POST | `/integrations/:id/reset-circuit` | DEVELOPER | Reset OPEN circuit breaker to CLOSED |
| Integrations | DELETE | `/integrations/:id` | ADMIN | Delete integration |
| Webhooks | POST | `/webhooks/:integrationId` | HMAC | Receive signed webhook (`202` accepted, `200` duplicate) |
| Events | GET | `/events` | VIEWER | Search/filter events (cursor pagination) |
| Events | GET | `/events/:id` | VIEWER | Event payload, deliveries, attempt history |
| Deliveries | GET | `/deliveries` | VIEWER | List deliveries (cursor pagination) |
| Deliveries | GET | `/deliveries/:id` | VIEWER | Delivery details & attempts |
| Deliveries | POST | `/deliveries/:id/replay` | DEVELOPER | Create new replay delivery (preserves history) |
| Analytics | GET | `/analytics/overview` | VIEWER | Summary metrics, health & recent failures |
| Analytics | GET | `/analytics/trends` | VIEWER | Time-bucketed delivery trends (`24h`, `7d`, `30d`) |
| AI | POST | `/ai/analyze/:deliveryId` | VIEWER | Analyze delivery failure with Gemini / fallback |
| AI | POST | `/ai/ask` | VIEWER | Ask AI assistant about org failures |
| Audit | GET | `/audit-logs` | VIEWER | Paginated organization audit log |

## Webhook Signature Verification

Send `X-RelayOps-Signature` header formatted as:
```text
t=<unix_timestamp_seconds>,v1=<hmac_sha256_hex>
```
Computed over `${timestamp}.${rawJsonBody}` using the integration's signing secret.
Plain `sha256=<hex>` over the raw body is also supported for testing simplicity.

