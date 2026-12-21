import { z } from 'zod';
import { EVENT_STATUS_VALUES } from '@relayops/shared/constants';

export const eventIdParamsSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid event ID'),
});

export const listEventsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  integrationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  status: z.enum(EVENT_STATUS_VALUES).optional(),
  eventType: z.string().trim().max(200).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().optional(),
});

