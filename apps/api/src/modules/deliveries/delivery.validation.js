import { z } from 'zod';
import { DELIVERY_STATUS_VALUES } from '@relayops/shared/constants';

export const deliveryIdParamsSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid delivery ID'),
});

export const listDeliveriesQuerySchema = z.object({
  status: z.enum(DELIVERY_STATUS_VALUES).optional(),
  integrationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  trigger: z.enum(['WEBHOOK', 'REPLAY', 'TEST_PING']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().optional(),
});

