import { ROLE_RANK } from '@relayops/shared/constants';
import { ApiError } from '../utils/ApiError.js';

/**
 * Ensures the authenticated user meets the minimum required role inside their organization.
 */
export function requireRole(minimumRole) {
  const requiredRank = ROLE_RANK[minimumRole];
  if (!requiredRank) throw new Error(`Unknown role: ${minimumRole}`);
  return (req, _res, next) => {
    if (!req.auth) return next(ApiError.unauthorized());
    const userRank = ROLE_RANK[req.auth.role] || 0;
    if (userRank < requiredRank) {
      return next(ApiError.forbidden(`Requires ${minimumRole} role or higher`));
    }
    return next();
  };
}

