import { sendSuccess } from '../../utils/ApiResponse.js';
import * as orgService from './organization.service.js';

export async function getCurrent(req, res) {
  const org = await orgService.getCurrentOrganization(req.auth.organizationId);
  return sendSuccess(res, { message: 'Organization fetched', data: org });
}

export async function updateCurrent(req, res) {
  const org = await orgService.updateOrganization({
    organizationId: req.auth.organizationId,
    data: req.validatedBody,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Organization updated', data: org });
}

export async function listMembers(req, res) {
  const members = await orgService.listMembers(req.auth.organizationId);
  return sendSuccess(res, { message: 'Members fetched', data: members });
}

export async function inviteMember(req, res) {
  const member = await orgService.inviteMember({
    organizationId: req.auth.organizationId,
    ...req.validatedBody,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { statusCode: 201, message: 'Member added to organization', data: member });
}

export async function changeMemberRole(req, res) {
  const member = await orgService.updateMemberRole({
    organizationId: req.auth.organizationId,
    memberId: req.validatedParams.memberId,
    role: req.validatedBody.role,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Member role updated', data: member });
}

export async function deleteMember(req, res) {
  await orgService.removeMember({
    organizationId: req.auth.organizationId,
    memberId: req.validatedParams.memberId,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Member removed from organization' });
}

