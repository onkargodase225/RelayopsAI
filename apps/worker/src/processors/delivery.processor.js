import {
  DELIVERY_STATUS,
  EVENT_STATUS,
  INTEGRATION_STATUS,
} from '@relayops/shared/constants';
import { models } from '../config/db.js';
import { logger } from '../config/logger.js';
import { getRedisPublisher } from '../config/redis.js';
import { dispatchHttpRequest } from '../services/httpClient.service.js';
import { classifyOutcome, calculateBackoffDelayMs } from '../services/retryPolicy.service.js';
import {
  evaluateCircuit,
  computeNextCircuitOnSuccess,
  computeNextCircuitOnFailure,
} from '../services/circuitBreaker.service.js';
import { scheduleRetryJob, pushToDlq } from '../queues/delivery.queue.js';
import { publishRealtimeEvent } from '../services/realtime.service.js';

async function invalidateAnalyticsCache(organizationId) {
  try {
    const pub = getRedisPublisher();
    if (pub.status !== 'ready') return;
    let cursor = '0';
    do {
      const [next, keys] = await pub.scan(cursor, 'MATCH', `analytics:${organizationId}:*`, 'COUNT', 100);
      cursor = next;
      if (keys.length) await pub.del(...keys);
    } while (cursor !== '0');
  } catch {
    // Non-fatal
  }
}

export async function processDeliveryJob(job) {
  const { deliveryId, organizationId, integrationId, eventRefId } = job.data;

  const [delivery, event, integration] = await Promise.all([
    models.Delivery.findById(deliveryId),
    models.Event.findById(eventRefId),
    models.Integration.findById(integrationId).select('+signingSecretEncrypted'),
  ]);

  if (!delivery || !event) {
    logger.warn({ deliveryId, eventRefId }, 'Skipping orphaned delivery job');
    return { skipped: true };
  }

  // Idempotency guard: do not re-process already finalized deliveries
  if (
    [DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.FAILED, DELIVERY_STATUS.DEAD_LETTER].includes(
      delivery.status,
    )
  ) {
    return { skipped: true, status: delivery.status };
  }

  if (!integration || integration.status !== INTEGRATION_STATUS.ACTIVE) {
    delivery.status = DELIVERY_STATUS.FAILED;
    delivery.lastError = integration
      ? 'Integration was disabled before delivery executed'
      : 'Integration no longer exists';
    delivery.completedAt = new Date();
    await delivery.save();

    await models.Event.updateOne(
      { _id: event._id },
      { $set: { status: EVENT_STATUS.FAILED } },
    );

    await publishRealtimeEvent(organizationId, 'delivery.updated', {
      deliveryId: String(delivery._id),
      eventRefId: String(event._id),
      eventId: event.eventId,
      integrationId,
      status: delivery.status,
      lastError: delivery.lastError,
    });
    return { status: delivery.status };
  }

  const nextAttemptNumber = delivery.attemptCount + 1;
  const maxAttempts = delivery.maxAttempts || integration.retryConfig?.maxAttempts || 5;

  // Circuit breaker check
  const circuitDecision = evaluateCircuit(integration.circuitBreaker);
  if (!circuitDecision.allowed) {
    const now = new Date();
    await models.DeliveryAttempt.create({
      organizationId,
      deliveryId: delivery._id,
      integrationId: integration._id,
      attemptNumber: nextAttemptNumber,
      requestUrl: integration.destinationUrl,
      requestMethod: integration.method || 'POST',
      httpStatus: null,
      responseBody: '',
      errorMessage: `Circuit breaker OPEN; deferring attempt by ${Math.round(circuitDecision.waitMs / 1000)}s`,
      errorCode: 'CIRCUIT_OPEN',
      latencyMs: 0,
      outcome: 'CIRCUIT_OPEN',
      retryDelayMs: nextAttemptNumber < maxAttempts ? circuitDecision.waitMs : null,
      startedAt: now,
      completedAt: now,
    });

    delivery.attemptCount = nextAttemptNumber;
    delivery.lastError = 'Destination circuit breaker is OPEN';

    if (nextAttemptNumber >= maxAttempts) {
      delivery.status = DELIVERY_STATUS.DEAD_LETTER;
      delivery.completedAt = now;
      delivery.nextRetryAt = null;
      await delivery.save();

      await models.Event.updateOne(
        { _id: event._id },
        { $set: { status: EVENT_STATUS.DEAD_LETTER, attemptCount: nextAttemptNumber } },
      );
      await pushToDlq(job.data, delivery.lastError);
    } else {
      delivery.status = DELIVERY_STATUS.RETRYING;
      delivery.nextRetryAt = new Date(Date.now() + circuitDecision.waitMs);
      await delivery.save();

      await scheduleRetryJob(job.data, nextAttemptNumber + 1, circuitDecision.waitMs);
    }

    await publishRealtimeEvent(organizationId, 'delivery.updated', {
      deliveryId: String(delivery._id),
      eventRefId: String(event._id),
      eventId: event.eventId,
      integrationId: String(integration._id),
      status: delivery.status,
      attemptCount: delivery.attemptCount,
      lastError: delivery.lastError,
    });
    return { status: delivery.status, circuitOpen: true };
  }

  // Mark IN_PROGRESS
  delivery.status = DELIVERY_STATUS.IN_PROGRESS;
  delivery.nextRetryAt = null;
  await delivery.save();

  // Execute HTTP request to destination
  const result = await dispatchHttpRequest({
    integration,
    event,
    attemptNumber: nextAttemptNumber,
  });

  const outcome = classifyOutcome({
    httpStatus: result.httpStatus,
    errorCode: result.errorCode,
  });

  let retryDelayMs = null;
  let finalDeliveryStatus;
  let finalEventStatus;

  if (outcome === 'SUCCESS') {
    finalDeliveryStatus = DELIVERY_STATUS.DELIVERED;
    finalEventStatus = EVENT_STATUS.DELIVERED;
    integration.circuitBreaker = computeNextCircuitOnSuccess(integration.circuitBreaker);
    await integration.save();
  } else if (outcome === 'PERMANENT_FAILURE') {
    finalDeliveryStatus = DELIVERY_STATUS.FAILED;
    finalEventStatus = EVENT_STATUS.FAILED;
  } else {
    // Retryable failure (5xx, 429, 408, network/timeout)
    integration.circuitBreaker = computeNextCircuitOnFailure(integration.circuitBreaker);
    await integration.save();

    if (nextAttemptNumber >= maxAttempts) {
      finalDeliveryStatus = DELIVERY_STATUS.DEAD_LETTER;
      finalEventStatus = EVENT_STATUS.DEAD_LETTER;
    } else {
      retryDelayMs = calculateBackoffDelayMs({
        attemptNumber: nextAttemptNumber,
        initialDelayMs: integration.retryConfig?.initialDelayMs || 2000,
        maxDelayMs: integration.retryConfig?.maxDelayMs || 60000,
        retryAfterHeader: result.responseHeaders?.['retry-after'],
      });
      finalDeliveryStatus = DELIVERY_STATUS.RETRYING;
      finalEventStatus = EVENT_STATUS.PENDING;
    }
  }

  // Persist immutable attempt record
  await models.DeliveryAttempt.create({
    organizationId,
    deliveryId: delivery._id,
    integrationId: integration._id,
    attemptNumber: nextAttemptNumber,
    requestUrl: integration.destinationUrl,
    requestMethod: integration.method || 'POST',
    httpStatus: result.httpStatus,
    responseHeaders: result.responseHeaders,
    responseBody: result.responseBody,
    errorMessage: result.errorMessage,
    errorCode: result.errorCode,
    latencyMs: result.latencyMs,
    outcome,
    retryDelayMs,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
  });

  // Update Delivery document
  delivery.attemptCount = nextAttemptNumber;
  delivery.lastHttpStatus = result.httpStatus;
  delivery.lastLatencyMs = result.latencyMs;
  delivery.lastError = result.errorMessage;
  delivery.status = finalDeliveryStatus;
  delivery.nextRetryAt = retryDelayMs ? new Date(Date.now() + retryDelayMs) : null;
  delivery.completedAt =
    [DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.FAILED, DELIVERY_STATUS.DEAD_LETTER].includes(
      finalDeliveryStatus,
    )
      ? new Date()
      : null;
  await delivery.save();

  // Update Event summary
  await models.Event.updateOne(
    { _id: event._id },
    {
      $set: {
        status: finalEventStatus,
        lastHttpStatus: result.httpStatus,
        lastLatencyMs: result.latencyMs,
        attemptCount: nextAttemptNumber,
        ...(finalEventStatus === EVENT_STATUS.DELIVERED ? { deliveredAt: new Date() } : {}),
      },
    },
  );

  // Schedule retry or push to Dead Letter Queue
  if (finalDeliveryStatus === DELIVERY_STATUS.RETRYING && retryDelayMs !== null) {
    await scheduleRetryJob(job.data, nextAttemptNumber + 1, retryDelayMs);
  } else if (finalDeliveryStatus === DELIVERY_STATUS.DEAD_LETTER) {
    await pushToDlq(job.data, result.errorMessage || 'Max delivery attempts exhausted');
  }

  await invalidateAnalyticsCache(organizationId);

  await publishRealtimeEvent(organizationId, 'delivery.updated', {
    deliveryId: String(delivery._id),
    eventRefId: String(event._id),
    eventId: event.eventId,
    integrationId: String(integration._id),
    integrationName: integration.name,
    status: finalDeliveryStatus,
    eventStatus: finalEventStatus,
    attemptCount: nextAttemptNumber,
    lastHttpStatus: result.httpStatus,
    lastLatencyMs: result.latencyMs,
    lastError: result.errorMessage,
    nextRetryAt: delivery.nextRetryAt,
    circuitState: integration.circuitBreaker?.state || 'CLOSED',
  });

  logger.info(
    {
      deliveryId,
      eventId: event.eventId,
      attemptNumber: nextAttemptNumber,
      httpStatus: result.httpStatus,
      outcome,
      status: finalDeliveryStatus,
      latencyMs: result.latencyMs,
      retryDelayMs,
    },
    'Processed delivery attempt',
  );

  return {
    status: finalDeliveryStatus,
    outcome,
    httpStatus: result.httpStatus,
    attemptNumber: nextAttemptNumber,
    retryDelayMs,
  };
}

