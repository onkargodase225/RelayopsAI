import { Router } from 'express';
import { isDatabaseReady } from '../../config/db.js';
import { isRedisReady } from '../../config/redis.js';

export const healthRoutes = Router();

healthRoutes.get('/live', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'alive',
    service: 'relayops-api',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

healthRoutes.get('/ready', async (_req, res) => {
  const mongoReady = isDatabaseReady();
  const redisReady = await isRedisReady();
  const ready = mongoReady && redisReady;

  res.status(ready ? 200 : 503).json({
    success: ready,
    ready,
    checks: {
      mongodb: mongoReady ? 'up' : 'down',
      redis: redisReady ? 'up' : 'down',
    },
    timestamp: new Date().toISOString(),
  });
});

