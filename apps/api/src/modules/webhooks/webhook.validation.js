import { z } from 'zod';

export const webhookParamsSchema = z.object({
  integrationId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid integration ID'),
});

export const webhookPayloadSchema = z.object({
  eventId: z.string().trim().min(1, 'eventId is required').max(200),
  eventType: z.string().trim().min(1, 'eventType is required').max(200),
  data: z.record(z.any()).or(z.array(z.any())).or(z.string()).or(z.number()).or(z.boolean()),
  timestamp: z.string().optional(),
});

