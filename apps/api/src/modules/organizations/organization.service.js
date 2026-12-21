import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { ROLES, AUDIT_ACTIONS } from '@relayops/shared/constants';
import { models } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.service.js';

export async function getCurrentOrganization(organizationId) {
  const org = await models.Organization.findById(organizationId).lean();
  if (!org) throw ApiError.notFound('Organization not found');
  const memberCount = await models.Membership.countDocuments({ organizationId });
  return {
    id: String(org._id),
    name: org.name,
    slug: org.slug,
    plan: org.plan,
    settings: org.settings,
    memberCount,
    createdAt: org.createdAt,
    updatedAt: org.updatedAt,
  };
}

export async function updateOrganization({ organizationId, data, actor, ipAddress }) {
  const update = {};
  if (data.name !== undefined) update.name = data.name;
  if (data.settings) {
    for (const [k, v] of Object.entries(data.settings)) {
      if (v !== undefined) update[`settings.${k}`] = v;
    }
  }

  const org = await models.Organization.findByIdAndUpdate(
    organizationId,
    { $set: update },
    { new: true, runValidators: true },
  ).lean();

  if (!org) throw ApiError.notFound('Organization not found');

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.ORG_SETTINGS_UPDATED,
    targetType: 'Organization',
    targetId: organizationId,
    summary: `Organization settings updated by ${actor.email}`,
    metadata: { changedFields: Object.keys(update) },
    ipAddress,
  });

  return {
    id: String(org._id),
    name: org.name,
    slug: org.slug,
    plan: org.plan,
    settings: org.settings,
    updatedAt: org.updatedAt,
  };
}

export async function listMembers(organizationId) {
  const memberships = await models.Membership.find({ organizationId })
    .populate('userId', 'name email lastLoginAt createdAt')
    .sort({ createdAt: 1 })
    .lean();

  return memberships
    .filter((m) => m.userId)
    .map((m) => ({
      id: String(m._id),
      userId: String(m.userId._id),
      name: m.userId.name,
      email: m.userId.email,
      role: m.role,
      lastLoginAt: m.userId.lastLoginAt,
      joinedAt: m.createdAt,
    }));
}

export async function inviteMember({ organizationId, email, name, password, role, actor, ipAddress }) {
  let user = await models.User.findOne({ email });
  let temporaryPassword = null;

  if (!user) {
    temporaryPassword = password || `RelayOps_${crypto.randomBytes(6).toString('base64url')}!`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    user = await models.User.create({
      name: name || email.split('@')[0],
      email,
      passwordHash,
      defaultOrganizationId: organizationId,
    });
  }

  const existingMembership = await models.Membership.findOne({
    organizationId,
    userId: user._id,
  }).lean();
  if (existingMembership) {
    throw ApiError.conflict('User is already a member of this organization', 'ALREADY_MEMBER');
  }

  const membership = await models.Membership.create({
    organizationId,
    userId: user._id,
    role,
    invitedBy: actor.userId,
  });

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.MEMBER_INVITED,
    targetType: 'Membership',
    targetId: membership._id,
    summary: `Added ${email} to organization as ${role}`,
    metadata: { email, role },
    ipAddress,
  });

  return {
    id: String(membership._id),
    userId: String(user._id),
    name: user.name,
    email: user.email,
    role: membership.role,
    joinedAt: membership.createdAt,
    ...(temporaryPassword && !password ? { temporaryPassword } : {}),
  };
}

export async function updateMemberRole({ organizationId, memberId, role, actor, ipAddress }) {
  const membership = await models.Membership.findOne({ _id: memberId, organizationId }).populate(
    'userId',
    'email name',
  );
  if (!membership) throw ApiError.notFound('Member not found');
  if (membership.role === ROLES.OWNER) {
    throw ApiError.forbidden('Owner role cannot be modified');
  }

  const previousRole = membership.role;
  membership.role = role;
  await membership.save();

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.MEMBER_ROLE_CHANGED,
    targetType: 'Membership',
    targetId: membership._id,
    summary: `Changed role of ${membership.userId?.email || memberId} from ${previousRole} to ${role}`,
    metadata: { previousRole, newRole: role },
    ipAddress,
  });

  return {
    id: String(membership._id),
    userId: String(membership.userId?._id || membership.userId),
    email: membership.userId?.email,
    name: membership.userId?.name,
    role: membership.role,
  };
}

export async function removeMember({ organizationId, memberId, actor, ipAddress }) {
  const membership = await models.Membership.findOne({ _id: memberId, organizationId }).populate(
    'userId',
    'email',
  );
  if (!membership) throw ApiError.notFound('Member not found');
  if (membership.role === ROLES.OWNER) {
    throw ApiError.forbidden('Organization owner cannot be removed');
  }
  if (String(membership.userId?._id || membership.userId) === actor.userId) {
    throw ApiError.badRequest('You cannot remove yourself from the organization');
  }

  await membership.deleteOne();

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.MEMBER_REMOVED,
    targetType: 'Membership',
    targetId: memberId,
    summary: `Removed ${membership.userId?.email || memberId} from organization`,
    ipAddress,
  });
}

