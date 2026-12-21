import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedisClient } from '../config/redis.js';
import { env } from '../config/env.js';

function createStore(prefix) {
  if (env.isTest) return undefined;
  try {
    const client = getRedisClient();
    return new RedisStore({
      prefix: `rl:${prefix}:`,
      sendCommand: async (...args) => {
        if (client.status !== 'ready') {
          throw new Error('Redis store unavailable');
        }
        return client.call(...args);
      },
    });
  } catch {
    return undefined;
  }
}

export function createApiRateLimiter() {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) => req.path.startsWith('/health'),
    store: createStore('api'),
    passOnStoreError: true,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: 'Too many requests, please slow down.',
        code: 'RATE_LIMITED',
      });
    },
  });
}

export function createWebhookRateLimiter() {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.WEBHOOK_RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: createStore('wh'),
    passOnStoreError: true,
    keyGenerator: (req) => req.params.integrationId || req.ip,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: 'Webhook rate limit exceeded for this integration.',
        code: 'RATE_LIMITED',
      });
    },
  });
}

export function createAuthRateLimiter() {
  return rateLimit({
    windowMs: 60000,
    max: env.isTest ? 1000 : 25,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: createStore('auth'),
    passOnStoreError: true,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Try again shortly.',
        code: 'RATE_LIMITED',
      });
    },
  });
}

