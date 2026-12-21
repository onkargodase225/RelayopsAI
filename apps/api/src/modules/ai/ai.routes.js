import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/ApiResponse.js';
import {
  analyzeDeliveryParamsSchema,
  analyzeBodySchema,
  askAssistantSchema,
} from './ai.validation.js';
import { analyzeDeliveryFailure, askAssistant } from './ai.service.js';

export const aiRoutes = Router();

aiRoutes.use(authenticate, requireRole(ROLES.VIEWER));

aiRoutes.post(
  '/analyze/:deliveryId',
  validate({ params: analyzeDeliveryParamsSchema, body: analyzeBodySchema }),
  asyncHandler(async (req, res) => {
    const data = await analyzeDeliveryFailure({
      organizationId: req.auth.organizationId,
      deliveryId: req.validatedParams.deliveryId,
      question: req.validatedBody?.question,
      actor: req.auth,
      ipAddress: req.ip,
    });
    return sendSuccess(res, { message: 'AI analysis complete', data });
  }),
);

aiRoutes.post(
  '/ask',
  validate({ body: askAssistantSchema }),
  asyncHandler(async (req, res) => {
    const data = await askAssistant({
      organizationId: req.auth.organizationId,
      question: req.validatedBody.question,
      integrationId: req.validatedBody.integrationId,
      actor: req.auth,
      ipAddress: req.ip,
    });
    return sendSuccess(res, { message: 'Assistant response ready', data });
  }),
);

