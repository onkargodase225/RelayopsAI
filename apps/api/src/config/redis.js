import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redisClient = null;
let subscriberClient = null;
let redisReady = false;

function buildClient(name, extraOptions = {}) {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
    family: 0,
    connectTimeout: 15000,
    retryStrategy: (times) => Math.min(times * 250, 5000),
    ...extraOptions,
  });

  client.on('ready', () => {
    if (name === 'primary') redisReady = true;
    logger.info({ client: name }, 'Redis ready');
  });
  client.on('error', (err) => {
    if (name === 'primary') redisReady = false;
    logger.warn({ client: name, err: err.message }, 'Redis connection issue');
  });
  client.on('close', () => {
    if (name === 'primary') redisReady = false;
  });

  return client;
}

export function getRedisClient() {
  if (!redisClient) {
    redisClient = buildClient('primary');
  }
  return redisClient;
}

export function getRedisSubscriber() {
  if (!subscriberClient) {
    subscriberClient = buildClient('subscriber');
  }
  return subscriberClient;
}

export async function connectRedis() {
  const primary = getRedisClient();
  try {
    await primary.connect();
    redisReady = true;
  } catch (err) {
    redisReady = false;
    logger.warn({ err: err.message }, 'Redis unavailable at startup; continuing with degraded mode');
  }
  return primary;
}

export async function disconnectRedis() {
  const clients = [redisClient, subscriberClient].filter(Boolean);
  for (const client of clients) {
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
  }
  redisClient = null;
  subscriberClient = null;
  redisReady = false;
}

export async function isRedisReady() {
  if (!redisClient || !redisReady) return false;
  try {
    const pong = await redisClient.ping();
    return pong === 'PONG';
  } catch {
    return false;
  }
}

export async function getCache(key) {
  if (!redisClient || !redisReady) return null;
  try {
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function setCache(key, value, ttlSeconds = 20) {
  if (!redisClient || !redisReady) return false;
  try {
    await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    return true;
  } catch {
    return false;
  }
}

export async function deleteCacheByPattern(pattern) {
  if (!redisClient || !redisReady) return;
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redisClient.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = next;
      if (keys.length) await redisClient.del(...keys);
    } while (cursor !== '0');
  } catch {
    // Non-fatal cache invalidation failure
  }
}

