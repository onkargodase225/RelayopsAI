import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/ApiResponse.js';
import {
  updateOrgSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  memberIdParamsSchema,
} from './organization.validation.js';
import * as orgController from './organization.controller.js';

export const organizationRoutes = Router();

organizationRoutes.use(authenticate);

organizationRoutes.get('/current', requireRole(ROLES.VIEWER), asyncHandler(orgController.getCurrent));
organizationRoutes.patch(
  '/current',
  requireRole(ROLES.ADMIN),
  validate({ body: updateOrgSchema }),
  asyncHandler(orgController.updateCurrent),
);
organizationRoutes.get('/members', requireRole(ROLES.VIEWER), asyncHandler(orgController.listMembers));
organizationRoutes.post(
  '/members',
  requireRole(ROLES.ADMIN),
  validate({ body: inviteMemberSchema }),
  asyncHandler(orgController.inviteMember),
);
organizationRoutes.patch(
  '/members/:memberId',
  requireRole(ROLES.ADMIN),
  validate({ params: memberIdParamsSchema, body: updateMemberRoleSchema }),
  asyncHandler(orgController.changeMemberRole),
);
organizationRoutes.delete(
  '/members/:memberId',
  requireRole(ROLES.ADMIN),
  validate({ params: memberIdParamsSchema }),
  asyncHandler(orgController.deleteMember),
);

