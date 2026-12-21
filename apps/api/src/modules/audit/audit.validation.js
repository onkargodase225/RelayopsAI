import { z } from 'zod';

export const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().optional(),
});

