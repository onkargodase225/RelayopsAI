import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/ApiResponse.js';
import { eventIdParamsSchema, listEventsQuerySchema } from './event.validation.js';
import * as eventController from './event.controller.js';

export const eventRoutes = Router();

eventRoutes.use(authenticate, requireRole(ROLES.VIEWER));

eventRoutes.get('/', validate({ query: listEventsQuerySchema }), asyncHandler(eventController.list));
eventRoutes.get('/:id', validate({ params: eventIdParamsSchema }), asyncHandler(eventController.getById));
