import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const boolSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return ['true', '1', 'yes'].includes(val.toLowerCase());
    return false;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/relayops'),
  REDIS_URL: z.string().min(1).default('redis://127.0.0.1:6379'),
  ENCRYPTION_KEY: z.string().min(16).default('dev_encryption_key_change_me_in_production_32'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  DEFAULT_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().min(1).max(50).default(5),
  CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().min(5000).max(600000).default(30000),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(2000),
  ALLOW_PRIVATE_DESTINATIONS: boolSchema,
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid worker environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const isProduction = parsed.data.NODE_ENV === 'production';
if (isProduction) {
  const key = parsed.data.ENCRYPTION_KEY;
  if (key === 'dev_encryption_key_change_me_in_production_32' || key.includes('replace_with_')) {
    console.error('FATAL: ENCRYPTION_KEY must be explicitly configured with a strong secret in production.');
    process.exit(1);
  }
}

export const env = Object.freeze({
  ...parsed.data,
  isTest: parsed.data.NODE_ENV === 'test',
  isProduction,
});

