import {
  INTEGRATION_STATUS,
  EVENT_STATUS,
  DELIVERY_STATUS,
  DELIVERY_TRIGGER,
  OUTBOX_STATUS,
  QUEUE_NAMES,
} from '@relayops/shared/constants';
import { decryptSecret, verifyWebhookSignature } from '@relayops/shared/crypto';
import { redactObject } from '@relayops/shared/redact';
import { models, mongoose, supportsTransactions } from '../../config/db.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { deleteCacheByPattern } from '../../config/redis.js';
import { ApiError } from '../../utils/ApiError.js';
import { tryDispatchOutboxRecord } from '../../queues/delivery.queue.js';
import { emitToOrganization } from '../../sockets/socket.js';

function sanitizeIncomingHeaders(headers = {}) {
  const allowed = {};
  for (const [key, val] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (
      lower === 'content-type' ||
      lower === 'user-agent' ||
      lower === 'x-request-id' ||
      lower === 'x-relayops-signature' ||
      lower === 'x-event-source'
    ) {
      allowed[lower] = Array.isArray(val) ? val.join(', ') : String(val);
    }
  }
  return redactObject(allowed);
}

async function persistEventAndOutbox({ integration, payload, headers, session = null }) {
  const opts = session ? { session } : {};

  const eventDocs = await models.Event.create(
    [
      {
        organizationId: integration.organizationId,
        integrationId: integration._id,
        eventId: payload.eventId,
        eventType: payload.eventType,
        payload,
        headers,
        status: EVENT_STATUS.PENDING,
        receivedAt: new Date(),
      },
    ],
    opts,
  );
  const event = eventDocs[0];

  const deliveryDocs = await models.Delivery.create(
    [
      {
        organizationId: integration.organizationId,
        integrationId: integration._id,
        eventRefId: event._id,
        eventId: payload.eventId,
        eventType: payload.eventType,
        trigger: DELIVERY_TRIGGER.WEBHOOK,
        status: DELIVERY_STATUS.PENDING,
        maxAttempts: integration.retryConfig?.maxAttempts || 5,
      },
    ],
    opts,
  );
  const delivery = deliveryDocs[0];

  event.latestDeliveryId = delivery._id;
  await event.save(opts);

  const outboxDocs = await models.Outbox.create(
    [
      {
        organizationId: integration.organizationId,
        deliveryId: delivery._id,
        queueName: QUEUE_NAMES.DELIVERY,
        jobName: 'deliver',
        payload: {
          deliveryId: String(delivery._id),
          organizationId: String(integration.organizationId),
          integrationId: String(integration._id),
          eventRefId: String(event._id),
        },
        status: OUTBOX_STATUS.PENDING,
      },
    ],
    opts,
  );

  return { event, delivery, outbox: outboxDocs[0] };
}

export async function ingestWebhook({ integrationId, rawBody, signatureHeader, headers, payload }) {
  const integration = await models.Integration.findById(integrationId).select(
    '+signingSecretEncrypted',
  );
  if (!integration) {
    throw ApiError.notFound('Integration not found');
  }
  if (integration.status !== INTEGRATION_STATUS.ACTIVE) {
    throw ApiError.conflict('Integration is currently disabled', 'INTEGRATION_DISABLED');
  }

  // Verify HMAC-SHA256 signature against exact raw request body
  let secret;
  try {
    secret = decryptSecret(integration.signingSecretEncrypted, env.ENCRYPTION_KEY);
  } catch (err) {
    logger.error({ integrationId, err: err.message }, 'Failed to decrypt integration signing secret');
    throw ApiError.serviceUnavailable('Unable to verify webhook signature');
  }

  const verification = verifyWebhookSignature({
    rawBody: rawBody || Buffer.from(JSON.stringify(payload)),
    secret,
    signatureHeader,
    toleranceSeconds: env.WEBHOOK_SIGNATURE_TOLERANCE_SECONDS,
  });
  if (!verification.valid) {
    throw ApiError.unauthorized(`Invalid webhook signature: ${verification.reason}`);
  }

  // Fast duplicate check before write (unique index remains authoritative!)
  const existing = await models.Event.findOne({
    organizationId: integration.organizationId,
    integrationId: integration._id,
    eventId: payload.eventId,
  })
    .select('_id eventId status latestDeliveryId')
    .lean();

  if (existing) {
    return {
      duplicate: true,
      eventRefId: String(existing._id),
      eventId: existing.eventId,
      deliveryId: existing.latestDeliveryId ? String(existing.latestDeliveryId) : null,
      status: existing.status,
    };
  }

  const sanitizedHeaders = sanitizeIncomingHeaders(headers);

  let persisted;
  try {
    if (supportsTransactions()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          persisted = await persistEventAndOutbox({
            integration,
            payload,
            headers: sanitizedHeaders,
            session,
          });
        });
      } finally {
        await session.endSession();
      }
    } else {
      persisted = await persistEventAndOutbox({
        integration,
        payload,
        headers: sanitizedHeaders,
      });
    }
  } catch (err) {
    // Handle concurrent duplicate arrival hitting unique index
    if (err.code === 11000) {
      const dup = await models.Event.findOne({
        organizationId: integration.organizationId,
        integrationId: integration._id,
        eventId: payload.eventId,
      })
        .select('_id eventId status latestDeliveryId')
        .lean();
      return {
        duplicate: true,
        eventRefId: dup ? String(dup._id) : null,
        eventId: payload.eventId,
        deliveryId: dup?.latestDeliveryId ? String(dup.latestDeliveryId) : null,
        status: dup?.status || EVENT_STATUS.PENDING,
      };
    }
    throw err;
  }

  // Attempt immediate dispatch; if Redis is momentarily down, outbox sweeper retries.
  const dispatched = await tryDispatchOutboxRecord(persisted.outbox._id);

  await deleteCacheByPattern(`analytics:${integration.organizationId}:*`);

  emitToOrganization(integration.organizationId, 'event.created', {
    id: String(persisted.event._id),
    eventId: persisted.event.eventId,
    eventType: persisted.event.eventType,
    integrationId: String(integration._id),
    integrationName: integration.name,
    status: persisted.event.status,
    deliveryId: String(persisted.delivery._id),
    createdAt: persisted.event.createdAt,
  });

  return {
    duplicate: false,
    queued: dispatched,
    eventRefId: String(persisted.event._id),
    eventId: persisted.event.eventId,
    deliveryId: String(persisted.delivery._id),
    status: EVENT_STATUS.PENDING,
  };
}

