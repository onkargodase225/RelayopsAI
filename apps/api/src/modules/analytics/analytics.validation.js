import { z } from 'zod';

export const trendsQuerySchema = z.object({
  range: z.enum(['24h', '7d', '30d']).default('24h'),
  integrationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
});

