import { Queue } from 'bullmq';
import { QUEUE_NAMES, OUTBOX_STATUS } from '@relayops/shared/constants';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { models } from '../config/db.js';

let deliveryQueue = null;
let dlqQueue = null;

function createConnectionOptions() {
  const url = new URL(env.REDIS_URL);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: url.pathname && url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    family: 0,
    maxRetriesPerRequest: null,
  };
}

export function getDeliveryQueue() {
  if (!deliveryQueue) {
    deliveryQueue = new Queue(QUEUE_NAMES.DELIVERY, {
      connection: createConnectionOptions(),
      defaultJobOptions: {
        removeOnComplete: { age: 86400, count: 1000 },
        removeOnFail: { age: 604800, count: 2000 },
      },
    });
  }
  return deliveryQueue;
}

export function getDlqQueue() {
  if (!dlqQueue) {
    dlqQueue = new Queue(QUEUE_NAMES.DLQ, {
      connection: createConnectionOptions(),
    });
  }
  return dlqQueue;
}

export async function enqueueDeliveryJob({ deliveryId, organizationId, integrationId, eventRefId, delayMs = 0 }) {
  const queue = getDeliveryQueue();
  const jobId = `delivery_${String(deliveryId)}`;
  await queue.add(
    'deliver',
    {
      deliveryId: String(deliveryId),
      organizationId: String(organizationId),
      integrationId: String(integrationId),
      eventRefId: String(eventRefId),
    },
    {
      jobId,
      delay: delayMs > 0 ? delayMs : 0,
      attempts: 1, // Worker explicitly controls retries with custom backoff/jitter & Retry-After
    },
  );
  return jobId;
}

export async function tryDispatchOutboxRecord(outboxId) {
  const record = await models.Outbox.findOne({
    _id: outboxId,
    status: OUTBOX_STATUS.PENDING,
  });
  if (!record) return false;

  try {
    await enqueueDeliveryJob(record.payload);
    record.status = OUTBOX_STATUS.DISPATCHED;
    record.dispatchedAt = new Date();
    record.lastError = null;
    record.dispatchAttempts += 1;
    await record.save();
    return true;
  } catch (err) {
    record.dispatchAttempts += 1;
    record.lastError = err.message;
    await record.save();
    logger.warn({ outboxId: String(record._id), err: err.message }, 'Outbox dispatch deferred');
    return false;
  }
}

export async function closeQueues() {
  for (const q of [deliveryQueue, dlqQueue]) {
    if (q) {
      try {
        await q.close();
      } catch {
        // Ignore shutdown errors
      }
    }
  }
  deliveryQueue = null;
  dlqQueue = null;
}

