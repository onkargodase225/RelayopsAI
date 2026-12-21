import { Router } from 'express';
import { validate } from '../../middlewares/validate.middleware.js';
import { createWebhookRateLimiter } from '../../middlewares/rateLimit.middleware.js';
import { asyncHandler } from '../../utils/ApiResponse.js';
import { webhookParamsSchema, webhookPayloadSchema } from './webhook.validation.js';
import { receive } from './webhook.controller.js';

export const webhookRoutes = Router();

webhookRoutes.post(
  '/:integrationId',
  createWebhookRateLimiter(),
  validate({ params: webhookParamsSchema, body: webhookPayloadSchema }),
  asyncHandler(receive),
);

