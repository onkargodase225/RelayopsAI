import mongoose from 'mongoose';
import { registerModels } from '@relayops/shared/models';
import { env } from './env.js';
import { logger } from './logger.js';

export const models = registerModels(mongoose);

export async function connectDatabase() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 20000,
    maxPoolSize: 15,
  });
  logger.info('Worker MongoDB connected');
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Worker MongoDB disconnected');
  }
}

