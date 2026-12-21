import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/ApiResponse.js';
import { deliveryIdParamsSchema, listDeliveriesQuerySchema } from './delivery.validation.js';
import * as deliveryController from './delivery.controller.js';

export const deliveryRoutes = Router();

deliveryRoutes.use(authenticate);

deliveryRoutes.get(
  '/',
  requireRole(ROLES.VIEWER),
  validate({ query: listDeliveriesQuerySchema }),
  asyncHandler(deliveryController.list),
);

deliveryRoutes.get(
  '/:id',
  requireRole(ROLES.VIEWER),
  validate({ params: deliveryIdParamsSchema }),
  asyncHandler(deliveryController.getById),
);

deliveryRoutes.post(
  '/:id/replay',
  requireRole(ROLES.DEVELOPER),
  validate({ params: deliveryIdParamsSchema }),
  asyncHandler(deliveryController.replay),
);

