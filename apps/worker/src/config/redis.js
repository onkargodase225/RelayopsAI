import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let publisher = null;

export function createBullConnectionOptions() {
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

export function getRedisPublisher() {
  if (!publisher) {
    publisher = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      family: 0,
      connectTimeout: 15000,
      retryStrategy: (times) => Math.min(times * 250, 5000),
    });
    publisher.on('error', (err) => logger.warn({ err: err.message }, 'Worker Redis publisher error'));
  }
  return publisher;
}

export async function connectRedisPublisher() {
  const pub = getRedisPublisher();
  try {
    if (pub.status === 'wait') await pub.connect();
    logger.info('Worker Redis publisher connected');
  } catch (err) {
    logger.warn({ err: err.message }, 'Worker Redis publisher unavailable');
  }
  return pub;
}

export async function disconnectRedisPublisher() {
  if (publisher) {
    try {
      await publisher.quit();
    } catch {
      publisher.disconnect();
    }
    publisher = null;
  }
}

