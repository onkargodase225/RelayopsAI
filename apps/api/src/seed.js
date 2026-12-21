import bcrypt from 'bcryptjs';
import {
  ROLES,
  INTEGRATION_TYPES,
  INTEGRATION_STATUS,
  EVENT_STATUS,
  DELIVERY_STATUS,
  DELIVERY_TRIGGER,
  AUDIT_ACTIONS,
} from '@relayops/shared/constants';
import { encryptSecret, generateSigningSecret } from '@relayops/shared/crypto';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase, models } from './config/db.js';
import { logger } from './config/logger.js';

const DEMO_EMAIL = 'demo@relayops.dev';
const DEMO_PASSWORD = 'Password123!';
const DEMO_ORG_SLUG = 'acme-commerce-demo';

async function seed() {
  await connectDatabase();

  let user = await models.User.findOne({ email: DEMO_EMAIL });
  if (!user) {
    user = await models.User.create({
      name: 'Alex Morgan',
      email: DEMO_EMAIL,
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
    });
  }

  let org = await models.Organization.findOne({ slug: DEMO_ORG_SLUG });
  if (!org) {
    org = await models.Organization.create({
      name: 'Acme Commerce',
      slug: DEMO_ORG_SLUG,
      plan: 'PRO',
      createdBy: user._id,
    });
  }

  user.defaultOrganizationId = org._id;
  await user.save();

  await models.Membership.findOneAndUpdate(
    { organizationId: org._id, userId: user._id },
    { $setOnInsert: { role: ROLES.OWNER } },
    { upsert: true, new: true },
  );

  const integrationDefs = [
    {
      name: 'Inventory Service',
      description: 'Updates warehouse stock levels when orders are placed.',
      type: INTEGRATION_TYPES.INVENTORY,
      destinationUrl: 'http://localhost:4001/webhooks/inventory',
      status: INTEGRATION_STATUS.ACTIVE,
    },
    {
      name: 'Payment Gateway',
      description: 'Receives payment confirmation and refund callbacks.',
      type: INTEGRATION_TYPES.STRIPE,
      destinationUrl: 'http://localhost:4001/webhooks/payments',
      status: INTEGRATION_STATUS.ACTIVE,
    },
    {
      name: 'Customer CRM',
      description: 'Syncs customer profile and lifecycle events to CRM.',
      type: INTEGRATION_TYPES.CRM,
      destinationUrl: 'http://localhost:4001/webhooks/crm',
      status: INTEGRATION_STATUS.ACTIVE,
    },
  ];

  const integrations = [];
  const createdSecrets = [];
  for (const def of integrationDefs) {
    let doc = await models.Integration.findOne({ organizationId: org._id, name: def.name });
    if (!doc) {
      const secret = generateSigningSecret();
      doc = await models.Integration.create({
        organizationId: org._id,
        ...def,
        method: 'POST',
        signingSecretEncrypted: encryptSecret(secret, env.ENCRYPTION_KEY),
        signingSecretPrefix: `${secret.slice(0, 10)}…`,
        createdBy: user._id,
      });
      createdSecrets.push({ name: def.name, id: String(doc._id), signingSecret: secret });
    }
    integrations.push(doc);
  }

  // Only seed sample events if org has none yet
  const existingEvents = await models.Event.countDocuments({ organizationId: org._id });
  if (existingEvents === 0) {
    const now = Date.now();
    const eventTypes = ['order.created', 'payment.completed', 'customer.updated', 'inventory.adjusted'];

    for (let i = 0; i < 42; i++) {
      const intg = integrations[i % integrations.length];
      const eventType = eventTypes[i % eventTypes.length];
      const eventId = `evt_seed_${1000 + i}`;
      const createdAt = new Date(now - i * 28 * 60 * 1000);
      const isDeadLetter = i === 2 || i === 11;
      const isFailed = i === 5 || i === 17 || i === 25;
      const isPending = i === 0;
      const status = isDeadLetter
        ? EVENT_STATUS.DEAD_LETTER
        : isFailed
          ? EVENT_STATUS.FAILED
          : isPending
            ? EVENT_STATUS.PENDING
            : EVENT_STATUS.DELIVERED;

      const payload = {
        eventId,
        eventType,
        data: {
          orderId: `ORD-${2000 + i}`,
          amount: 500 + (i * 175) % 4500,
          currency: 'USD',
          customer: `Customer ${(i % 8) + 1}`,
        },
      };

      const event = await models.Event.create({
        organizationId: org._id,
        integrationId: intg._id,
        eventId,
        eventType,
        payload,
        status,
        attemptCount: isDeadLetter ? 5 : isFailed ? 1 : isPending ? 0 : i % 7 === 0 ? 2 : 1,
        lastHttpStatus: isDeadLetter ? 500 : isFailed ? 400 : isPending ? null : 200,
        lastLatencyMs: isPending ? null : 95 + (i * 73) % 520,
        receivedAt: createdAt,
        deliveredAt: status === EVENT_STATUS.DELIVERED ? new Date(createdAt.getTime() + 300) : null,
        createdAt,
        updatedAt: createdAt,
      });

      const deliveryStatus =
        status === EVENT_STATUS.DEAD_LETTER
          ? DELIVERY_STATUS.DEAD_LETTER
          : status === EVENT_STATUS.FAILED
            ? DELIVERY_STATUS.FAILED
            : status === EVENT_STATUS.PENDING
              ? DELIVERY_STATUS.PENDING
              : DELIVERY_STATUS.DELIVERED;

      const delivery = await models.Delivery.create({
        organizationId: org._id,
        integrationId: intg._id,
        eventRefId: event._id,
        eventId,
        eventType,
        trigger: DELIVERY_TRIGGER.WEBHOOK,
        status: deliveryStatus,
        attemptCount: event.attemptCount,
        maxAttempts: 5,
        lastHttpStatus: event.lastHttpStatus,
        lastLatencyMs: event.lastLatencyMs,
        lastError: isDeadLetter
          ? 'Destination responded with HTTP 500 Internal Server Error'
          : isFailed
            ? 'Destination rejected payload with HTTP 400 Bad Request'
            : null,
        completedAt: isPending ? null : new Date(createdAt.getTime() + 500),
        createdAt,
        updatedAt: createdAt,
      });

      event.latestDeliveryId = delivery._id;
      await event.save();

      const attemptCount = Math.max(event.attemptCount, 0);
      for (let a = 1; a <= attemptCount; a++) {
        const finalAttempt = a === attemptCount;
        const ok = status === EVENT_STATUS.DELIVERED && finalAttempt;
        const start = new Date(createdAt.getTime() + a * 1500);
        const latency = 110 + ((i + a) * 67) % 480;
        const end = new Date(start.getTime() + latency);
        await models.DeliveryAttempt.create({
          organizationId: org._id,
          deliveryId: delivery._id,
          integrationId: intg._id,
          attemptNumber: a,
          requestUrl: intg.destinationUrl,
          requestMethod: 'POST',
          httpStatus: ok ? 200 : isFailed ? 400 : 500,
          responseBody: ok
            ? '{"received":true}'
            : isFailed
              ? '{"error":"Invalid order schema"}'
              : '{"error":"Internal Server Error","code":"DB_CONN_RESET"}',
          errorMessage: ok ? null : isFailed ? 'HTTP 400 Bad Request' : 'HTTP 500 Internal Server Error',
          latencyMs: latency,
          outcome: ok ? 'SUCCESS' : isFailed ? 'PERMANENT_FAILURE' : 'RETRYABLE_FAILURE',
          retryDelayMs: ok || finalAttempt ? null : Math.min(2000 * 2 ** (a - 1), 60000),
          startedAt: start,
          completedAt: end,
        });
      }
    }

    await models.AuditLog.create({
      organizationId: org._id,
      actorId: user._id,
      actorEmail: user.email,
      actorRole: ROLES.OWNER,
      action: AUDIT_ACTIONS.ORG_CREATED,
      targetType: 'Organization',
      targetId: org._id,
      summary: 'Seeded demo workspace "Acme Commerce" with sample integrations and events',
    });
  }

  logger.info(
    {
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      organization: org.name,
      integrationsCreated: createdSecrets.length,
    },
    'Seed completed successfully',
  );
  console.log('\nDemo Account:');
  console.log(`  Email:    ${DEMO_EMAIL}`);
  console.log(`  Password: ${DEMO_PASSWORD}`);
  if (createdSecrets.length) {
    console.log('\nNew Integration Signing Secrets (save these for Postman testing):');
    for (const s of createdSecrets) {
      console.log(`  ${s.name} (${s.id}): ${s.signingSecret}`);
    }
  }
  await disconnectDatabase();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
