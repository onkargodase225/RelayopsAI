import bcrypt from 'bcryptjs';
import { ROLES, AUDIT_ACTIONS } from '@relayops/shared/constants';
import { hashToken } from '@relayops/shared/crypto';
import { models } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../middlewares/auth.middleware.js';
import { recordAuditLog } from '../audit/audit.service.js';

const BCRYPT_ROUNDS = 10;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function slugify(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || 'org'}-${suffix}`;
}

function buildTokenPayload(user, orgId, role) {
  return {
    sub: String(user._id),
    email: user.email,
    name: user.name,
    orgId: String(orgId),
    role,
  };
}

function sanitizeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

function sanitizeOrg(org) {
  return {
    id: String(org._id),
    name: org.name,
    slug: org.slug,
    plan: org.plan,
    settings: org.settings,
    createdAt: org.createdAt,
  };
}

async function persistRefreshToken(userId, refreshToken) {
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);
  const tokenHash = hashToken(refreshToken);

  // Keep at most 5 active sessions per user and prune expired entries
  await models.User.updateOne(
    { _id: userId },
    {
      $pull: { refreshTokenHashes: { expiresAt: { $lt: new Date() } } },
    },
  );
  await models.User.updateOne(
    { _id: userId },
    {
      $push: {
        refreshTokenHashes: {
          $each: [{ hash: tokenHash, expiresAt, createdAt: new Date() }],
          $slice: -5,
        },
      },
      $set: { lastLoginAt: new Date() },
    },
  );
}

export async function registerUser({ name, email, password, organizationName, ipAddress }) {
  const existing = await models.User.findOne({ email }).lean();
  if (existing) {
    throw ApiError.conflict('An account with this email already exists', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await models.User.create({
    name,
    email,
    passwordHash,
  });

  const organization = await models.Organization.create({
    name: organizationName,
    slug: slugify(organizationName),
    createdBy: user._id,
  });

  user.defaultOrganizationId = organization._id;
  await user.save();

  await models.Membership.create({
    organizationId: organization._id,
    userId: user._id,
    role: ROLES.OWNER,
  });

  const tokenPayload = buildTokenPayload(user, organization._id, ROLES.OWNER);
  const accessToken = signAccessToken(tokenPayload);
  const refreshToken = signRefreshToken(tokenPayload);
  await persistRefreshToken(user._id, refreshToken);

  await recordAuditLog({
    organizationId: organization._id,
    actor: { userId: user._id, email: user.email, role: ROLES.OWNER },
    action: AUDIT_ACTIONS.ORG_CREATED,
    targetType: 'Organization',
    targetId: organization._id,
    summary: `Organization "${organization.name}" created by ${user.email}`,
    ipAddress,
  });

  return {
    user: sanitizeUser(user),
    organization: sanitizeOrg(organization),
    role: ROLES.OWNER,
    accessToken,
    refreshToken,
  };
}

export async function loginUser({ email, password }) {
  const user = await models.User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  let membership = null;
  if (user.defaultOrganizationId) {
    membership = await models.Membership.findOne({
      userId: user._id,
      organizationId: user.defaultOrganizationId,
    }).lean();
  }
  if (!membership) {
    membership = await models.Membership.findOne({ userId: user._id }).sort({ createdAt: 1 }).lean();
  }
  if (!membership) {
    throw ApiError.forbidden('Account is not associated with any organization');
  }

  const organization = await models.Organization.findById(membership.organizationId).lean();
  if (!organization) {
    throw ApiError.notFound('Organization not found');
  }

  const tokenPayload = buildTokenPayload(user, organization._id, membership.role);
  const accessToken = signAccessToken(tokenPayload);
  const refreshToken = signRefreshToken(tokenPayload);
  await persistRefreshToken(user._id, refreshToken);

  return {
    user: sanitizeUser(user),
    organization: sanitizeOrg(organization),
    role: membership.role,
    accessToken,
    refreshToken,
  };
}

export async function refreshSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw ApiError.unauthorized('Refresh token required');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw ApiError.unauthorized('Refresh token is invalid or expired');
  }

  const incomingHash = hashToken(rawRefreshToken);
  const user = await models.User.findById(decoded.sub).select('+refreshTokenHashes');
  if (!user) {
    throw ApiError.unauthorized('User session not found');
  }

  const matched = user.refreshTokenHashes.find(
    (item) => item.hash === incomingHash && item.expiresAt > new Date(),
  );
  if (!matched) {
    // Possible reuse — invalidate all stored refresh tokens for safety
    user.refreshTokenHashes = [];
    await user.save();
    throw ApiError.unauthorized('Refresh token has been revoked');
  }

  const membership = await models.Membership.findOne({
    userId: user._id,
    organizationId: decoded.orgId,
  }).lean();
  if (!membership) {
    throw ApiError.unauthorized('Organization membership revoked');
  }

  // Rotate token
  user.refreshTokenHashes = user.refreshTokenHashes.filter((item) => item.hash !== incomingHash);
  const tokenPayload = buildTokenPayload(user, membership.organizationId, membership.role);
  const accessToken = signAccessToken(tokenPayload);
  const newRefreshToken = signRefreshToken(tokenPayload);
  user.refreshTokenHashes.push({
    hash: hashToken(newRefreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    createdAt: new Date(),
  });
  await user.save();

  const organization = await models.Organization.findById(membership.organizationId).lean();

  return {
    user: sanitizeUser(user),
    organization: organization ? sanitizeOrg(organization) : null,
    role: membership.role,
    accessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logoutUser(rawRefreshToken) {
  if (!rawRefreshToken) return;
  try {
    const decoded = verifyRefreshToken(rawRefreshToken);
    const tokenHash = hashToken(rawRefreshToken);
    await models.User.updateOne(
      { _id: decoded.sub },
      { $pull: { refreshTokenHashes: { hash: tokenHash } } },
    );
  } catch {
    // Already expired/invalid token — logout still succeeds
  }
}

export async function getCurrentProfile({ userId, organizationId, role }) {
  const [user, organization] = await Promise.all([
    models.User.findById(userId).lean(),
    models.Organization.findById(organizationId).lean(),
  ]);
  if (!user || !organization) {
    throw ApiError.notFound('Account or organization not found');
  }
  return {
    user: sanitizeUser(user),
    organization: sanitizeOrg(organization),
    role,
  };
}

