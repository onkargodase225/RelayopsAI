import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present (Docker injects env vars directly; dotenv won't override them).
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
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/relayops'),
  REDIS_URL: z.string().min(1).default('redis://127.0.0.1:6379'),

  JWT_ACCESS_SECRET: z.string().min(16).default('dev_access_secret_change_me_in_production_32'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev_refresh_secret_change_me_in_production_32'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  ENCRYPTION_KEY: z.string().min(16).default('dev_encryption_key_change_me_in_production_32'),

  CLIENT_URL: z.string().default('http://localhost:3000'),

  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(2000),
  WEBHOOK_MAX_BODY_BYTES: z.coerce.number().int().min(1024).max(5242880).default(262144),
  WEBHOOK_SIGNATURE_TOLERANCE_SECONDS: z.coerce.number().int().min(0).max(86400).default(300),
  ALLOW_PRIVATE_DESTINATIONS: boolSchema,

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).default(120),
  WEBHOOK_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).default(300),

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const isProduction = parsed.data.NODE_ENV === 'production';

// Fail fast in production if insecure defaults are still present.
if (isProduction) {
  const forbiddenDefaults = [
    ['JWT_ACCESS_SECRET', 'dev_access_secret_change_me_in_production_32'],
    ['JWT_REFRESH_SECRET', 'dev_refresh_secret_change_me_in_production_32'],
    ['ENCRYPTION_KEY', 'dev_encryption_key_change_me_in_production_32'],
  ];
  for (const [key, fallback] of forbiddenDefaults) {
    if (parsed.data[key] === fallback || parsed.data[key].includes('replace_with_')) {
      console.error(`FATAL: ${key} must be explicitly configured with a strong secret in production.`);
      process.exit(1);
    }
  }
}

export const env = Object.freeze({
  ...parsed.data,
  isProduction,
  isTest: parsed.data.NODE_ENV === 'test',
  clientOrigins: parsed.data.CLIENT_URL.split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
});

