import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@relayops/shared/constants';
import { createBullConnectionOptions } from '../config/redis.js';

let deliveryQueue = null;
let dlqQueue = null;

export function getDeliveryQueue() {
  if (!deliveryQueue) {
    deliveryQueue = new Queue(QUEUE_NAMES.DELIVERY, {
      connection: createBullConnectionOptions(),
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
      connection: createBullConnectionOptions(),
    });
  }
  return dlqQueue;
}

export async function scheduleRetryJob(payload, attemptNumber, delayMs) {
  const queue = getDeliveryQueue();
  await queue.add('deliver', payload, {
    jobId: `delivery_${payload.deliveryId}_attempt_${attemptNumber}`,
    delay: Math.max(0, delayMs),
    attempts: 1,
  });
}

export async function pushToDlq(payload, reason) {
  const dlq = getDlqQueue();
  await dlq.add(
    'dead-letter',
    {
      ...payload,
      reason,
      failedAt: new Date().toISOString(),
    },
    {
      jobId: `dlq_${payload.deliveryId}`,
      removeOnComplete: false,
    },
  );
}

export async function closeWorkerQueues() {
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

