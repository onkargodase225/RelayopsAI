import { Worker } from 'bullmq';
import { QUEUE_NAMES } from '@relayops/shared/constants';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import {
  createBullConnectionOptions,
  connectRedisPublisher,
  disconnectRedisPublisher,
} from './config/redis.js';
import { processDeliveryJob } from './processors/delivery.processor.js';
import { closeWorkerQueues } from './queues/delivery.queue.js';

let bullWorker;
let shuttingDown = false;

async function bootstrap() {
  await connectDatabase();
  await connectRedisPublisher();

  bullWorker = new Worker(QUEUE_NAMES.DELIVERY, processDeliveryJob, {
    connection: createBullConnectionOptions(),
    concurrency: env.WORKER_CONCURRENCY,
  });

  bullWorker.on('ready', () => {
    logger.info(
      {
        queue: QUEUE_NAMES.DELIVERY,
        concurrency: env.WORKER_CONCURRENCY,
        allowPrivateDestinations: env.ALLOW_PRIVATE_DESTINATIONS,
      },
      'RelayOps AI Delivery Worker ready',
    );
  });

  bullWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'BullMQ delivery job threw an unexpected error');
  });

  bullWorker.on('error', (err) => {
    logger.error({ err: err.message }, 'BullMQ worker error');
  });
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Worker graceful shutdown initiated');

  try {
    if (bullWorker) {
      await bullWorker.close();
    }
    await closeWorkerQueues();
    await disconnectRedisPublisher();
    await disconnectDatabase();
    logger.info('Worker shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error({ err: err.message }, 'Error during worker shutdown');
    process.exit(1);
  }
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

bootstrap().catch((err) => {
  logger.fatal({ err: err.message }, 'Failed to start RelayOps AI worker');
  process.exit(1);
});

