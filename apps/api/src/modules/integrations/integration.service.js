import {
  INTEGRATION_STATUS,
  AUDIT_ACTIONS,
  DELIVERY_TRIGGER,
  OUTBOX_STATUS,
  QUEUE_NAMES,
  EVENT_STATUS,
  DELIVERY_STATUS,
} from '@relayops/shared/constants';
import { encryptSecret, generateSigningSecret } from '@relayops/shared/crypto';
import { validateDestinationUrl } from '@relayops/shared/ssrf';
import { models } from '../../config/db.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { deleteCacheByPattern } from '../../config/redis.js';
import { tryDispatchOutboxRecord } from '../../queues/delivery.queue.js';
import { emitToOrganization } from '../../sockets/socket.js';

function encryptHeaders(headers = []) {
  return headers.map((h) => ({
    key: h.key,
    valueEncrypted: encryptSecret(h.value, env.ENCRYPTION_KEY),
    isSecret: Boolean(h.isSecret),
    preview: h.isSecret ? '••••••••' : h.value.length > 48 ? `${h.value.slice(0, 48)}…` : h.value,
  }));
}

export function sanitizeIntegration(doc) {
  return {
    id: String(doc._id),
    organizationId: String(doc.organizationId),
    name: doc.name,
    description: doc.description || '',
    type: doc.type,
    destinationUrl: doc.destinationUrl,
    method: doc.method,
    status: doc.status,
    signingSecretPrefix: doc.signingSecretPrefix || 'whsec_***',
    customHeaders: (doc.customHeaders || []).map((h) => ({
      key: h.key,
      isSecret: Boolean(h.isSecret),
      preview: h.isSecret ? '••••••••' : h.preview,
    })),
    retryConfig: doc.retryConfig,
    circuitBreaker: doc.circuitBreaker,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function assertSafeDestination(url) {
  const check = await validateDestinationUrl(url, {
    allowPrivate: env.ALLOW_PRIVATE_DESTINATIONS,
  });
  if (!check.valid) {
    throw ApiError.badRequest(`Invalid destination URL: ${check.reason}`, [
      { field: 'destinationUrl', message: check.reason },
    ]);
  }
}

export async function createIntegration({ organizationId, data, actor, ipAddress }) {
  await assertSafeDestination(data.destinationUrl);

  const signingSecret = generateSigningSecret();
  const integration = await models.Integration.create({
    organizationId,
    name: data.name,
    description: data.description,
    type: data.type,
    destinationUrl: data.destinationUrl,
    method: data.method,
    customHeaders: encryptHeaders(data.customHeaders),
    signingSecretEncrypted: encryptSecret(signingSecret, env.ENCRYPTION_KEY),
    signingSecretPrefix: `${signingSecret.slice(0, 10)}…`,
    status: INTEGRATION_STATUS.ACTIVE,
    retryConfig: data.retryConfig || undefined,
    createdBy: actor.userId,
  });

  await deleteCacheByPattern(`analytics:${organizationId}:*`);

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.INTEGRATION_CREATED,
    targetType: 'Integration',
    targetId: integration._id,
    summary: `Created integration "${integration.name}" (${integration.type})`,
    metadata: { name: integration.name, type: integration.type, destinationUrl: integration.destinationUrl },
    ipAddress,
  });

  const sanitized = sanitizeIntegration(integration);
  emitToOrganization(organizationId, 'integration.updated', sanitized);

  // Signing secret is returned ONCE on creation.
  return {
    integration: sanitized,
    signingSecret,
  };
}

export async function listIntegrations({ organizationId, status, type, search }) {
  const filter = { organizationId };
  if (status) filter.status = status;
  if (type) filter.type = type;
  if (search) filter.name = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

  const docs = await models.Integration.find(filter).sort({ createdAt: -1 }).lean();
  if (!docs.length) return [];

  // Enrich with 24h delivery stats via aggregation
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const stats = await models.Delivery.aggregate([
    {
      $match: {
        organizationId: docs[0].organizationId,
        createdAt: { $gte: since },
      },
    },
    {
      $group: {
        _id: '$integrationId',
        total: { $sum: 1 },
        delivered: { $sum: { $cond: [{ $eq: ['$status', 'DELIVERED'] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $in: ['$status', ['FAILED', 'DEAD_LETTER']] }, 1, 0] } },
        avgLatencyMs: { $avg: '$lastLatencyMs' },
      },
    },
  ]);

  const statMap = new Map(stats.map((s) => [String(s._id), s]));

  return docs.map((doc) => {
    const s = statMap.get(String(doc._id));
    return {
      ...sanitizeIntegration(doc),
      stats24h: {
        total: s?.total || 0,
        delivered: s?.delivered || 0,
        failed: s?.failed || 0,
        successRate: s && s.total > 0 ? Number(((s.delivered / s.total) * 100).toFixed(1)) : 100,
        avgLatencyMs: s?.avgLatencyMs ? Math.round(s.avgLatencyMs) : 0,
      },
    };
  });
}

export async function getIntegrationById({ organizationId, id }) {
  const doc = await models.Integration.findOne({ _id: id, organizationId }).lean();
  if (!doc) throw ApiError.notFound('Integration not found');

  const [totalEvents, deliveredCount, failedCount, avgAgg] = await Promise.all([
    models.Event.countDocuments({ organizationId, integrationId: doc._id }),
    models.Delivery.countDocuments({ organizationId, integrationId: doc._id, status: 'DELIVERED' }),
    models.Delivery.countDocuments({
      organizationId,
      integrationId: doc._id,
      status: { $in: ['FAILED', 'DEAD_LETTER'] },
    }),
    models.Delivery.aggregate([
      { $match: { organizationId: doc.organizationId, integrationId: doc._id, lastLatencyMs: { $ne: null } } },
      { $group: { _id: null, avg: { $avg: '$lastLatencyMs' } } },
    ]),
  ]);

  const totalDeliveries = deliveredCount + failedCount;
  return {
    ...sanitizeIntegration(doc),
    metrics: {
      totalEvents,
      deliveredCount,
      failedCount,
      successRate: totalDeliveries > 0 ? Number(((deliveredCount / totalDeliveries) * 100).toFixed(1)) : 100,
      avgLatencyMs: avgAgg[0]?.avg ? Math.round(avgAgg[0].avg) : 0,
    },
  };
}

export async function updateIntegration({ organizationId, id, data, actor, ipAddress }) {
  const integration = await models.Integration.findOne({ _id: id, organizationId });
  if (!integration) throw ApiError.notFound('Integration not found');

  if (data.destinationUrl !== undefined) {
    await assertSafeDestination(data.destinationUrl);
    integration.destinationUrl = data.destinationUrl;
  }
  const previousStatus = integration.status;
  if (data.name !== undefined) integration.name = data.name;
  if (data.description !== undefined) integration.description = data.description;
  if (data.type !== undefined) integration.type = data.type;
  if (data.method !== undefined) integration.method = data.method;
  if (data.status !== undefined) integration.status = data.status;
  if (data.customHeaders !== undefined) {
    integration.customHeaders = encryptHeaders(data.customHeaders);
  }
  if (data.retryConfig) {
    integration.retryConfig = {
      ...integration.retryConfig.toObject(),
      ...data.retryConfig,
    };
  }

  await integration.save();
  await deleteCacheByPattern(`analytics:${organizationId}:*`);

  let action = AUDIT_ACTIONS.INTEGRATION_UPDATED;
  if (previousStatus !== integration.status) {
    action =
      integration.status === INTEGRATION_STATUS.DISABLED
        ? AUDIT_ACTIONS.INTEGRATION_DISABLED
        : AUDIT_ACTIONS.INTEGRATION_ENABLED;
  }

  await recordAuditLog({
    organizationId,
    actor,
    action,
    targetType: 'Integration',
    targetId: integration._id,
    summary: `Updated integration "${integration.name}" (${Object.keys(data).join(', ')})`,
    metadata: { changedFields: Object.keys(data) },
    ipAddress,
  });

  const sanitized = sanitizeIntegration(integration);
  emitToOrganization(organizationId, 'integration.updated', sanitized);
  return sanitized;
}

export async function rotateSigningSecret({ organizationId, id, actor, ipAddress }) {
  const integration = await models.Integration.findOne({ _id: id, organizationId }).select(
    '+signingSecretEncrypted',
  );
  if (!integration) throw ApiError.notFound('Integration not found');

  const newSecret = generateSigningSecret();
  integration.signingSecretEncrypted = encryptSecret(newSecret, env.ENCRYPTION_KEY);
  integration.signingSecretPrefix = `${newSecret.slice(0, 10)}…`;
  await integration.save();

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.INTEGRATION_SECRET_ROTATED,
    targetType: 'Integration',
    targetId: integration._id,
    summary: `Rotated signing secret for integration "${integration.name}"`,
    ipAddress,
  });

  return {
    integration: sanitizeIntegration(integration),
    signingSecret: newSecret,
  };
}

export async function deleteIntegration({ organizationId, id, actor, ipAddress }) {
  const integration = await models.Integration.findOneAndDelete({ _id: id, organizationId });
  if (!integration) throw ApiError.notFound('Integration not found');

  await deleteCacheByPattern(`analytics:${organizationId}:*`);

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.INTEGRATION_DELETED,
    targetType: 'Integration',
    targetId: id,
    summary: `Deleted integration "${integration.name}"`,
    ipAddress,
  });
}

export async function sendTestPing({ organizationId, id, actor, ipAddress }) {
  const integration = await models.Integration.findOne({ _id: id, organizationId });
  if (!integration) throw ApiError.notFound('Integration not found');
  if (integration.status !== INTEGRATION_STATUS.ACTIVE) {
    throw ApiError.badRequest('Cannot test a disabled integration. Enable it first.');
  }

  const eventId = `ping_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    eventId,
    eventType: 'relayops.ping',
    data: {
      message: 'Connectivity test event from RelayOps AI',
      integrationId: String(integration._id),
      integrationName: integration.name,
      timestamp: new Date().toISOString(),
    },
  };

  const event = await models.Event.create({
    organizationId,
    integrationId: integration._id,
    eventId,
    eventType: 'relayops.ping',
    payload,
    status: EVENT_STATUS.PENDING,
  });

  const delivery = await models.Delivery.create({
    organizationId,
    integrationId: integration._id,
    eventRefId: event._id,
    eventId,
    eventType: 'relayops.ping',
    trigger: DELIVERY_TRIGGER.TEST_PING,
    status: DELIVERY_STATUS.PENDING,
    maxAttempts: 1,
  });

  event.latestDeliveryId = delivery._id;
  await event.save();

  const outbox = await models.Outbox.create({
    organizationId,
    deliveryId: delivery._id,
    queueName: QUEUE_NAMES.DELIVERY,
    jobName: 'deliver',
    payload: {
      deliveryId: String(delivery._id),
      organizationId: String(organizationId),
      integrationId: String(integration._id),
      eventRefId: String(event._id),
    },
    status: OUTBOX_STATUS.PENDING,
  });

  await tryDispatchOutboxRecord(outbox._id);

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.INTEGRATION_TESTED,
    targetType: 'Integration',
    targetId: integration._id,
    summary: `Sent test ping ${eventId} to "${integration.name}"`,
    metadata: { eventId, deliveryId: String(delivery._id) },
    ipAddress,
  });

  return {
    eventId,
    eventRefId: String(event._id),
    deliveryId: String(delivery._id),
    status: DELIVERY_STATUS.PENDING,
  };
}

export async function resetCircuitBreaker({ organizationId, id, actor, ipAddress }) {
  const integration = await models.Integration.findOneAndUpdate(
    { _id: id, organizationId },
    {
      $set: {
        'circuitBreaker.state': 'CLOSED',
        'circuitBreaker.failureCount': 0,
        'circuitBreaker.openedAt': null,
        'circuitBreaker.nextAttemptAt': null,
      },
    },
    { new: true },
  );
  if (!integration) throw ApiError.notFound('Integration not found');

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.INTEGRATION_UPDATED,
    targetType: 'Integration',
    targetId: integration._id,
    summary: `Manually reset circuit breaker for "${integration.name}"`,
    ipAddress,
  });

  const sanitized = sanitizeIntegration(integration);
  emitToOrganization(organizationId, 'integration.updated', sanitized);
  return sanitized;
}

