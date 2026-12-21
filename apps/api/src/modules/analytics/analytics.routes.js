import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/ApiResponse.js';
import { trendsQuerySchema } from './analytics.validation.js';
import { getOverviewAnalytics, getDeliveryTrends } from './analytics.service.js';

export const analyticsRoutes = Router();

analyticsRoutes.use(authenticate, requireRole(ROLES.VIEWER));

analyticsRoutes.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const data = await getOverviewAnalytics(req.auth.organizationId);
    return sendSuccess(res, { message: 'Overview analytics fetched', data });
  }),
);

analyticsRoutes.get(
  '/trends',
  validate({ query: trendsQuerySchema }),
  asyncHandler(async (req, res) => {
    const data = await getDeliveryTrends({
      organizationId: req.auth.organizationId,
      ...req.validatedQuery,
    });
    return sendSuccess(res, { message: 'Delivery trends fetched', data });
  }),
);

