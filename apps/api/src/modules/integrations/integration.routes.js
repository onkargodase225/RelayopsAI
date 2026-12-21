import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/ApiResponse.js';
import {
  createIntegrationSchema,
  updateIntegrationSchema,
  listIntegrationsQuerySchema,
  integrationIdParamsSchema,
} from './integration.validation.js';
import * as integrationController from './integration.controller.js';

export const integrationRoutes = Router();

integrationRoutes.use(authenticate);

integrationRoutes.get(
  '/',
  requireRole(ROLES.VIEWER),
  validate({ query: listIntegrationsQuerySchema }),
  asyncHandler(integrationController.list),
);

integrationRoutes.post(
  '/',
  requireRole(ROLES.DEVELOPER),
  validate({ body: createIntegrationSchema }),
  asyncHandler(integrationController.create),
);

integrationRoutes.get(
  '/:id',
  requireRole(ROLES.VIEWER),
  validate({ params: integrationIdParamsSchema }),
  asyncHandler(integrationController.getById),
);

integrationRoutes.patch(
  '/:id',
  requireRole(ROLES.DEVELOPER),
  validate({ params: integrationIdParamsSchema, body: updateIntegrationSchema }),
  asyncHandler(integrationController.update),
);

integrationRoutes.post(
  '/:id/rotate-secret',
  requireRole(ROLES.ADMIN),
  validate({ params: integrationIdParamsSchema }),
  asyncHandler(integrationController.rotateSecret),
);

integrationRoutes.post(
  '/:id/test',
  requireRole(ROLES.DEVELOPER),
  validate({ params: integrationIdParamsSchema }),
  asyncHandler(integrationController.testPing),
);

integrationRoutes.post(
  '/:id/reset-circuit',
  requireRole(ROLES.DEVELOPER),
  validate({ params: integrationIdParamsSchema }),
  asyncHandler(integrationController.resetCircuit),
);

integrationRoutes.delete(
  '/:id',
  requireRole(ROLES.ADMIN),
  validate({ params: integrationIdParamsSchema }),
  asyncHandler(integrationController.remove),
);
