import jwt from 'jsonwebtoken';
import { models } from '../config/db.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/ApiResponse.js';

export function signAccessToken(payload) {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_EXPIRES_IN });
}

export function signRefreshToken(payload) {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, { expiresIn: env.JWT_REFRESH_EXPIRES_IN });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET);
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET);
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Missing or invalid Authorization header');
  }
  const token = header.slice(7).trim();
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Access token is invalid or expired');
  }

  const membership = await models.Membership.findOne({
    userId: decoded.sub,
    organizationId: decoded.orgId,
  })
    .select('role organizationId userId')
    .lean();

  if (!membership) {
    throw ApiError.unauthorized('Organization membership is no longer valid');
  }

  req.auth = {
    userId: String(decoded.sub),
    email: decoded.email,
    name: decoded.name,
    organizationId: String(membership.organizationId),
    role: membership.role,
  };

  next();
});

