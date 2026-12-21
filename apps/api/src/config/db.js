import mongoose from 'mongoose';
import { registerModels } from '@relayops/shared/models';
import { env } from './env.js';
import { logger } from './logger.js';

export const models = registerModels(mongoose);

let transactionsSupportedCache = null;

export async function connectDatabase() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 20000,
    maxPoolSize: 20,
  });
  logger.info({ uri: env.MONGODB_URI.replace(/\/\/[^@]*@/, '//***@') }, 'MongoDB connected');
  await detectTransactionSupport();
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

export async function detectTransactionSupport() {
  if (transactionsSupportedCache !== null) return transactionsSupportedCache;
  try {
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    transactionsSupportedCache = Boolean(hello.setName || hello.msg === 'isdbgrid');
    if (!transactionsSupportedCache) {
      logger.warn(
        'MongoDB is running standalone without a replica set; transactional outbox will use durable sequential writes + outbox sweeper.',
      );
    }
  } catch {
    transactionsSupportedCache = false;
  }
  return transactionsSupportedCache;
}

export function supportsTransactions() {
  return Boolean(transactionsSupportedCache);
}

export { mongoose };

