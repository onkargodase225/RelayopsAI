import { OUTBOX_STATUS } from '@relayops/shared/constants';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { models, isDatabaseReady } from '../config/db.js';
import { tryDispatchOutboxRecord } from './delivery.queue.js';

let timer = null;
let sweeping = false;

async function sweepPendingOutbox() {
  if (sweeping || !isDatabaseReady()) return;
  sweeping = true;
  try {
    const pending = await models.Outbox.find({ status: OUTBOX_STATUS.PENDING })
      .sort({ createdAt: 1 })
      .limit(25)
      .select('_id')
      .lean();

    for (const item of pending) {
      await tryDispatchOutboxRecord(item._id);
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Outbox sweep failed');
  } finally {
    sweeping = false;
  }
}

export function startOutboxDispatcher() {
  if (timer) return;
  timer = setInterval(sweepPendingOutbox, env.OUTBOX_POLL_INTERVAL_MS);
  timer.unref?.();
  logger.info({ intervalMs: env.OUTBOX_POLL_INTERVAL_MS }, 'Outbox dispatcher started');
}

export function stopOutboxDispatcher() {
  if (timer) {
    clearInterval(timer);
    timer = null;
    logger.info('Outbox dispatcher stopped');
  }
}

