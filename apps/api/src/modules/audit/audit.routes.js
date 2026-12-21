import { Router } from 'express';
import { ROLES } from '@relayops/shared/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/ApiResponse.js';
import { listAuditLogsQuerySchema } from './audit.validation.js';
import { listAuditLogs } from './audit.service.js';

export const auditRoutes = Router();

auditRoutes.use(authenticate, requireRole(ROLES.VIEWER));

auditRoutes.get(
  '/',
  validate({ query: listAuditLogsQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await listAuditLogs({
      organizationId: req.auth.organizationId,
      ...req.validatedQuery,
    });
    return sendSuccess(res, {
      message: 'Audit logs fetched',
      data: result.items,
      meta: { nextCursor: result.nextCursor, hasMore: result.hasMore },
    });
  }),
);

