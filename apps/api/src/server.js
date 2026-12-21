import http from 'node:http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { createApp } from './app.js';
import { initializeSocketServer, closeSocketServer } from './sockets/socket.js';
import { startOutboxDispatcher, stopOutboxDispatcher } from './queues/outbox.dispatcher.js';
import { closeQueues } from './queues/delivery.queue.js';

let server;
let shuttingDown = false;

async function bootstrap() {
  await connectDatabase();
  await connectRedis();

  const app = createApp();
  server = http.createServer(app);
  initializeSocketServer(server);
  startOutboxDispatcher();

  server.listen(env.PORT, env.HOST, () => {
    logger.info(
      {
        port: env.PORT,
        host: env.HOST,
        nodeEnv: env.NODE_ENV,
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        allowPrivateDestinations: env.ALLOW_PRIVATE_DESTINATIONS,
      },
      'RelayOps AI API server listening',
    );
  });
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown initiated');

  const forceExit = setTimeout(() => {
    logger.error('Shutdown timed out; forcing exit');
    process.exit(1);
  }, 10000);
  forceExit.unref?.();

  try {
    stopOutboxDispatcher();
    await closeSocketServer();
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    await closeQueues();
    await disconnectRedis();
    await disconnectDatabase();
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error({ err: err.message }, 'Error during shutdown');
    process.exit(1);
  }
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error({ reason: reason instanceof Error ? reason.message : reason }, 'Unhandled promise rejection');
});

bootstrap().catch((err) => {
  logger.fatal({ err: err.message }, 'Failed to start RelayOps AI API server');
  process.exit(1);
});

