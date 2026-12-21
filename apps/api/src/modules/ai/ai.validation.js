import { z } from 'zod';
import { SEVERITY_LEVELS } from '@relayops/shared/constants';

export const analyzeDeliveryParamsSchema = z.object({
  deliveryId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid delivery ID'),
});

export const analyzeBodySchema = z.object({
  question: z.string().trim().max(500).optional(),
});

export const askAssistantSchema = z.object({
  question: z.string().trim().min(3, 'Question must be at least 3 characters').max(500),
  integrationId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
});

export const aiAnalysisResponseSchema = z.object({
  summary: z.string().min(5).max(800),
  possibleCauses: z.array(z.string().min(2).max(400)).min(1).max(6),
  suggestedActions: z.array(z.string().min(2).max(400)).min(1).max(6),
  severity: z.enum(SEVERITY_LEVELS),
});

