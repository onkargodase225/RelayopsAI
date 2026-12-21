import { z } from 'zod';
import { INTEGRATION_TYPE_VALUES, INTEGRATION_STATUS_VALUES, HTTP_METHODS } from '@relayops/shared/constants';

const headerSchema = z.object({
  key: z.string().trim().min(1).max(100),
  value: z.string().max(2048),
  isSecret: z.boolean().optional().default(false),
});

const retryConfigSchema = z.object({
  maxAttempts: z.coerce.number().int().min(1).max(10).default(5),
  initialDelayMs: z.coerce.number().int().min(500).max(60000).default(2000),
  maxDelayMs: z.coerce.number().int().min(1000).max(600000).default(60000),
  timeoutMs: z.coerce.number().int().min(1000).max(30000).default(10000),
});

export const integrationIdParamsSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid integration ID'),
});

export const createIntegrationSchema = z.object({
  name: z.string().trim().min(2, 'Integration name is required').max(100),
  description: z.string().trim().max(400).optional().default(''),
  type: z.enum(INTEGRATION_TYPE_VALUES).default('REST_API'),
  destinationUrl: z.string().trim().url('Destination URL must be a valid URL').max(2048),
  method: z.enum(HTTP_METHODS).default('POST'),
  customHeaders: z.array(headerSchema).max(20).optional().default([]),
  retryConfig: retryConfigSchema.optional(),
});

export const updateIntegrationSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(400).optional(),
  type: z.enum(INTEGRATION_TYPE_VALUES).optional(),
  destinationUrl: z.string().trim().url('Destination URL must be a valid URL').max(2048).optional(),
  method: z.enum(HTTP_METHODS).optional(),
  status: z.enum(INTEGRATION_STATUS_VALUES).optional(),
  customHeaders: z.array(headerSchema).max(20).optional(),
  retryConfig: retryConfigSchema.partial().optional(),
});

export const listIntegrationsQuerySchema = z.object({
  status: z.enum(INTEGRATION_STATUS_VALUES).optional(),
  type: z.enum(INTEGRATION_TYPE_VALUES).optional(),
  search: z.string().trim().max(100).optional(),
});

