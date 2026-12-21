import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  base: { service: 'relayops-worker', env: env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
});

