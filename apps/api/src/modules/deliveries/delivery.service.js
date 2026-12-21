import {
  DELIVERY_STATUS,
  DELIVERY_TRIGGER,
  INTEGRATION_STATUS,
  OUTBOX_STATUS,
  QUEUE_NAMES,
  AUDIT_ACTIONS,
} from '@relayops/shared/constants';
import { models } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { buildCursorFilter, encodeCursor } from '../../utils/pagination.js';
import { tryDispatchOutboxRecord } from '../../queues/delivery.queue.js';
import { deleteCacheByPattern } from '../../config/redis.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { emitToOrganization } from '../../sockets/socket.js';

export async function listDeliveries({ organizationId, status, integrationId, trigger, limit, cursor }) {
  const filter = { organizationId };
  if (status) filter.status = status;
  if (integrationId) filter.integrationId = integrationId;
  if (trigger) filter.trigger = trigger;

  const cursorFilter = buildCursorFilter(cursor);
  if (cursorFilter) Object.assign(filter, cursorFilter);

  const items = await models.Delivery.find(filter)
    .populate('integrationId', 'name type destinationUrl')
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore ? encodeCursor(page[page.length - 1]) : null;

  return {
    items: page.map((d) => ({
      id: String(d._id),
      eventRefId: String(d.eventRefId),
      eventId: d.eventId,
      eventType: d.eventType,
      trigger: d.trigger,
      replayedFromDeliveryId: d.replayedFromDeliveryId ? String(d.replayedFromDeliveryId) : null,
      status: d.status,
      attemptCount: d.attemptCount,
      maxAttempts: d.maxAttempts,
      lastHttpStatus: d.lastHttpStatus,
      lastLatencyMs: d.lastLatencyMs,
      lastError: d.lastError,
      nextRetryAt: d.nextRetryAt,
      completedAt: d.completedAt,
      createdAt: d.createdAt,
      hasAiAnalysis: Boolean(d.aiAnalysis?.summary),
      integration: d.integrationId
        ? {
            id: String(d.integrationId._id),
            name: d.integrationId.name,
            type: d.integrationId.type,
            destinationUrl: d.integrationId.destinationUrl,
          }
        : null,
    })),
    nextCursor,
    hasMore,
  };
}

export async function getDeliveryById({ organizationId, id }) {
  const delivery = await models.Delivery.findOne({ _id: id, organizationId })
    .populate('integrationId', 'name type destinationUrl method status retryConfig circuitBreaker')
    .populate('eventRefId', 'eventId eventType payload headers receivedAt')
    .lean();

  if (!delivery) throw ApiError.notFound('Delivery not found');

  const attempts = await models.DeliveryAttempt.find({
    organizationId,
    deliveryId: delivery._id,
  })
    .sort({ attemptNumber: 1 })
    .lean();

  return {
    id: String(delivery._id),
    eventId: delivery.eventId,
    eventType: delivery.eventType,
    eventRefId: delivery.eventRefId ? String(delivery.eventRefId._id) : null,
    trigger: delivery.trigger,
    replayedFromDeliveryId: delivery.replayedFromDeliveryId ? String(delivery.replayedFromDeliveryId) : null,
    status: delivery.status,
    attemptCount: delivery.attemptCount,
    maxAttempts: delivery.maxAttempts,
    lastHttpStatus: delivery.lastHttpStatus,
    lastLatencyMs: delivery.lastLatencyMs,
    lastError: delivery.lastError,
    nextRetryAt: delivery.nextRetryAt,
    completedAt: delivery.completedAt,
    createdAt: delivery.createdAt,
    aiAnalysis: delivery.aiAnalysis?.summary ? delivery.aiAnalysis : null,
    integration: delivery.integrationId
      ? {
          id: String(delivery.integrationId._id),
          name: delivery.integrationId.name,
          type: delivery.integrationId.type,
          destinationUrl: delivery.integrationId.destinationUrl,
          method: delivery.integrationId.method,
          status: delivery.integrationId.status,
          retryConfig: delivery.integrationId.retryConfig,
          circuitBreaker: delivery.integrationId.circuitBreaker,
        }
      : null,
    event: delivery.eventRefId
      ? {
          id: String(delivery.eventRefId._id),
          eventId: delivery.eventRefId.eventId,
          eventType: delivery.eventRefId.eventType,
          payload: delivery.eventRefId.payload,
          headers: delivery.eventRefId.headers,
          receivedAt: delivery.eventRefId.receivedAt,
        }
      : null,
    attempts: attempts.map((a) => ({
      id: String(a._id),
      attemptNumber: a.attemptNumber,
      requestUrl: a.requestUrl,
      requestMethod: a.requestMethod,
      httpStatus: a.httpStatus,
      responseHeaders: a.responseHeaders,
      responseBody: a.responseBody,
      errorMessage: a.errorMessage,
      errorCode: a.errorCode,
      latencyMs: a.latencyMs,
      outcome: a.outcome,
      retryDelayMs: a.retryDelayMs,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
    })),
  };
}

/**
 * Replays a delivery WITHOUT mutating the original delivery or attempt history.
 * Creates a fresh Delivery record linked via replayedFromDeliveryId and enqueues it.
 */
export async function replayDelivery({ organizationId, id, actor, ipAddress }) {
  const original = await models.Delivery.findOne({ _id: id, organizationId });
  if (!original) throw ApiError.notFound('Delivery not found');

  const integration = await models.Integration.findOne({
    _id: original.integrationId,
    organizationId,
  });
  if (!integration) {
    throw ApiError.notFound('Associated integration no longer exists');
  }
  if (integration.status !== INTEGRATION_STATUS.ACTIVE) {
    throw ApiError.conflict('Cannot replay delivery for a disabled integration. Enable it first.');
  }

  const eligibleStatuses = [
    DELIVERY_STATUS.FAILED,
    DELIVERY_STATUS.DEAD_LETTER,
    DELIVERY_STATUS.DELIVERED,
  ];
  if (!eligibleStatuses.includes(original.status)) {
    throw ApiError.conflict(`Delivery in status "${original.status}" cannot be replayed right now`);
  }

  const replayDoc = await models.Delivery.create({
    organizationId,
    integrationId: integration._id,
    eventRefId: original.eventRefId,
    eventId: original.eventId,
    eventType: original.eventType,
    trigger: DELIVERY_TRIGGER.REPLAY,
    replayedFromDeliveryId: original._id,
    replayedBy: actor.userId,
    status: DELIVERY_STATUS.PENDING,
    attemptCount: 0,
    maxAttempts: integration.retryConfig?.maxAttempts || 5,
  });

  await models.Event.updateOne(
    { _id: original.eventRefId, organizationId },
    {
      $set: {
        latestDeliveryId: replayDoc._id,
        status: 'PENDING',
      },
    },
  );

  const outbox = await models.Outbox.create({
    organizationId,
    deliveryId: replayDoc._id,
    queueName: QUEUE_NAMES.DELIVERY,
    jobName: 'deliver',
    payload: {
      deliveryId: String(replayDoc._id),
      organizationId: String(organizationId),
      integrationId: String(integration._id),
      eventRefId: String(original.eventRefId),
    },
    status: OUTBOX_STATUS.PENDING,
  });

  const queued = await tryDispatchOutboxRecord(outbox._id);
  await deleteCacheByPattern(`analytics:${organizationId}:*`);

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.EVENT_REPLAYED,
    targetType: 'Delivery',
    targetId: replayDoc._id,
    summary: `Replayed event ${original.eventId} (from delivery ${original._id})`,
    metadata: {
      eventId: original.eventId,
      replayedFromDeliveryId: String(original._id),
      newDeliveryId: String(replayDoc._id),
    },
    ipAddress,
  });

  emitToOrganization(organizationId, 'delivery.updated', {
    deliveryId: String(replayDoc._id),
    eventRefId: String(original.eventRefId),
    eventId: original.eventId,
    integrationId: String(integration._id),
    status: DELIVERY_STATUS.PENDING,
    trigger: DELIVERY_TRIGGER.REPLAY,
  });

  return {
    id: String(replayDoc._id),
    replayedFromDeliveryId: String(original._id),
    eventId: original.eventId,
    status: DELIVERY_STATUS.PENDING,
    queued,
  };
}

