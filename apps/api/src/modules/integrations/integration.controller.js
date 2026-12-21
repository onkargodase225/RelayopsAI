import { sendSuccess } from '../../utils/ApiResponse.js';
import * as integrationService from './integration.service.js';

export async function create(req, res) {
  const result = await integrationService.createIntegration({
    organizationId: req.auth.organizationId,
    data: req.validatedBody,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Integration created successfully. Copy your signing secret now — it will not be shown again.',
    data: result,
  });
}

export async function list(req, res) {
  const items = await integrationService.listIntegrations({
    organizationId: req.auth.organizationId,
    ...req.validatedQuery,
  });
  return sendSuccess(res, { message: 'Integrations fetched', data: items });
}

export async function getById(req, res) {
  const item = await integrationService.getIntegrationById({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
  });
  return sendSuccess(res, { message: 'Integration details fetched', data: item });
}

export async function update(req, res) {
  const item = await integrationService.updateIntegration({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
    data: req.validatedBody,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Integration updated', data: item });
}

export async function rotateSecret(req, res) {
  const result = await integrationService.rotateSigningSecret({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, {
    message: 'Signing secret rotated. Copy it now — it will not be shown again.',
    data: result,
  });
}

export async function remove(req, res) {
  await integrationService.deleteIntegration({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Integration deleted' });
}

export async function testPing(req, res) {
  const result = await integrationService.sendTestPing({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, {
    statusCode: 202,
    message: 'Test ping event queued for delivery',
    data: result,
  });
}

export async function resetCircuit(req, res) {
  const result = await integrationService.resetCircuitBreaker({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, {
    message: 'Circuit breaker reset to CLOSED',
    data: result,
  });
}

