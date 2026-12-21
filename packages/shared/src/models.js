import {
  ROLE_VALUES,
  INTEGRATION_TYPE_VALUES,
  INTEGRATION_STATUS_VALUES,
  HTTP_METHODS,
  DELIVERY_STATUS_VALUES,
  EVENT_STATUS_VALUES,
  DELIVERY_TRIGGER,
  OUTBOX_STATUS,
  CIRCUIT_STATE_VALUES,
  CIRCUIT_STATE,
  SEVERITY_LEVELS,
} from './constants.js';

/**
 * Registers all RelayOps AI Mongoose models on the provided mongoose instance.
 * Sharing this factory between API and Worker guarantees identical schemas and indexes.
 */
export function registerModels(mongoose) {
  const { Schema } = mongoose;

  function getOrCreate(name, schema) {
    return mongoose.models[name] || mongoose.model(name, schema);
  }

  // 1. Users
  const userSchema = new Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 100 },
      email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 180 },
      passwordHash: { type: String, required: true, select: false },
      defaultOrganizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
      lastLoginAt: { type: Date, default: null },
      refreshTokenHashes: {
        type: [
          {
            hash: { type: String, required: true },
            expiresAt: { type: Date, required: true },
            createdAt: { type: Date, default: Date.now },
          },
        ],
        select: false,
        default: [],
      },
    },
    { timestamps: true, versionKey: false },
  );

  // 2. Organizations
  const organizationSchema = new Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 140 },
      plan: { type: String, enum: ['STARTER', 'PRO', 'ENTERPRISE'], default: 'STARTER' },
      settings: {
        defaultMaxAttempts: { type: Number, default: 5, min: 1, max: 10 },
        defaultInitialDelayMs: { type: Number, default: 2000, min: 500, max: 60000 },
        defaultTimeoutMs: { type: Number, default: 10000, min: 1000, max: 30000 },
        retentionDays: { type: Number, default: 30, min: 1, max: 365 },
      },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    { timestamps: true, versionKey: false },
  );

  // 3. Memberships
  const membershipSchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
      role: { type: String, enum: ROLE_VALUES, required: true, default: 'DEVELOPER' },
      invitedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    { timestamps: true, versionKey: false },
  );
  membershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });

  // 4. Integrations
  const integrationSchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      name: { type: String, required: true, trim: true, maxlength: 100 },
      description: { type: String, trim: true, maxlength: 400, default: '' },
      type: { type: String, enum: INTEGRATION_TYPE_VALUES, default: 'REST_API' },
      destinationUrl: { type: String, required: true, trim: true, maxlength: 2048 },
      method: { type: String, enum: HTTP_METHODS, default: 'POST' },
      customHeaders: {
        type: [
          {
            key: { type: String, required: true, trim: true, maxlength: 100 },
            valueEncrypted: { type: String, required: true },
            isSecret: { type: Boolean, default: false },
            preview: { type: String, default: '' },
          },
        ],
        default: [],
      },
      signingSecretEncrypted: { type: String, required: true, select: false },
      signingSecretPrefix: { type: String, default: '' },
      status: { type: String, enum: INTEGRATION_STATUS_VALUES, default: 'ACTIVE' },
      retryConfig: {
        maxAttempts: { type: Number, default: 5, min: 1, max: 10 },
        initialDelayMs: { type: Number, default: 2000, min: 500, max: 60000 },
        maxDelayMs: { type: Number, default: 60000, min: 1000, max: 600000 },
        timeoutMs: { type: Number, default: 10000, min: 1000, max: 30000 },
      },
      circuitBreaker: {
        state: { type: String, enum: CIRCUIT_STATE_VALUES, default: CIRCUIT_STATE.CLOSED },
        failureCount: { type: Number, default: 0 },
        successCount: { type: Number, default: 0 },
        openedAt: { type: Date, default: null },
        nextAttemptAt: { type: Date, default: null },
        lastFailureAt: { type: Date, default: null },
        lastSuccessAt: { type: Date, default: null },
      },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    { timestamps: true, versionKey: false },
  );
  integrationSchema.index({ organizationId: 1, name: 1 }, { unique: true });
  integrationSchema.index({ organizationId: 1, status: 1, createdAt: -1 });

  // 5. Events (original incoming webhook payload, immutable source of truth)
  const eventSchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      integrationId: { type: Schema.Types.ObjectId, ref: 'Integration', required: true },
      eventId: { type: String, required: true, trim: true, maxlength: 200 },
      eventType: { type: String, required: true, trim: true, maxlength: 200 },
      payload: { type: Schema.Types.Mixed, required: true },
      headers: { type: Schema.Types.Mixed, default: {} },
      status: { type: String, enum: EVENT_STATUS_VALUES, default: 'PENDING' },
      latestDeliveryId: { type: Schema.Types.ObjectId, ref: 'Delivery', default: null },
      lastHttpStatus: { type: Number, default: null },
      lastLatencyMs: { type: Number, default: null },
      attemptCount: { type: Number, default: 0 },
      receivedAt: { type: Date, default: Date.now },
      deliveredAt: { type: Date, default: null },
    },
    { timestamps: true, versionKey: false },
  );
  // Durable idempotency guarantee
  eventSchema.index({ organizationId: 1, integrationId: 1, eventId: 1 }, { unique: true });
  // Recent events cursor pagination
  eventSchema.index({ organizationId: 1, createdAt: -1, _id: -1 });
  // Filter by status
  eventSchema.index({ organizationId: 1, status: 1, createdAt: -1, _id: -1 });
  // Filter by integration
  eventSchema.index({ organizationId: 1, integrationId: 1, createdAt: -1, _id: -1 });

  // 6. Deliveries (individual delivery operation — webhook or replay)
  const deliverySchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      integrationId: { type: Schema.Types.ObjectId, ref: 'Integration', required: true },
      eventRefId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
      eventId: { type: String, required: true },
      eventType: { type: String, required: true },
      trigger: { type: String, enum: Object.values(DELIVERY_TRIGGER), default: DELIVERY_TRIGGER.WEBHOOK },
      replayedFromDeliveryId: { type: Schema.Types.ObjectId, ref: 'Delivery', default: null },
      replayedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      status: { type: String, enum: DELIVERY_STATUS_VALUES, default: 'PENDING' },
      attemptCount: { type: Number, default: 0 },
      maxAttempts: { type: Number, default: 5 },
      lastHttpStatus: { type: Number, default: null },
      lastLatencyMs: { type: Number, default: null },
      lastError: { type: String, default: null },
      nextRetryAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
      aiAnalysis: {
        summary: { type: String, default: null },
        possibleCauses: { type: [String], default: [] },
        suggestedActions: { type: [String], default: [] },
        severity: { type: String, enum: [...SEVERITY_LEVELS, null], default: null },
        provider: { type: String, default: null },
        analyzedAt: { type: Date, default: null },
      },
    },
    { timestamps: true, versionKey: false },
  );
  deliverySchema.index({ organizationId: 1, eventRefId: 1, createdAt: -1 });
  deliverySchema.index({ organizationId: 1, status: 1, createdAt: -1, _id: -1 });
  deliverySchema.index({ organizationId: 1, integrationId: 1, createdAt: -1 });
  deliverySchema.index({ organizationId: 1, createdAt: -1, _id: -1 });

  // 7. DeliveryAttempts (immutable attempt history)
  const deliveryAttemptSchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      deliveryId: { type: Schema.Types.ObjectId, ref: 'Delivery', required: true },
      integrationId: { type: Schema.Types.ObjectId, ref: 'Integration', required: true },
      attemptNumber: { type: Number, required: true, min: 1 },
      requestUrl: { type: String, required: true },
      requestMethod: { type: String, required: true },
      httpStatus: { type: Number, default: null },
      responseHeaders: { type: Schema.Types.Mixed, default: {} },
      responseBody: { type: String, default: '' },
      errorMessage: { type: String, default: null },
      errorCode: { type: String, default: null },
      latencyMs: { type: Number, default: null },
      outcome: { type: String, enum: ['SUCCESS', 'RETRYABLE_FAILURE', 'PERMANENT_FAILURE', 'CIRCUIT_OPEN'], required: true },
      retryDelayMs: { type: Number, default: null },
      startedAt: { type: Date, required: true },
      completedAt: { type: Date, required: true },
    },
    { timestamps: false, versionKey: false },
  );
  deliveryAttemptSchema.index({ deliveryId: 1, attemptNumber: 1 }, { unique: true });
  deliveryAttemptSchema.index({ organizationId: 1, completedAt: -1 });

  // 8. Outbox (transactional outbox guaranteeing durable enqueue)
  const outboxSchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      deliveryId: { type: Schema.Types.ObjectId, ref: 'Delivery', required: true, unique: true },
      queueName: { type: String, required: true },
      jobName: { type: String, required: true },
      payload: { type: Schema.Types.Mixed, required: true },
      status: { type: String, enum: Object.values(OUTBOX_STATUS), default: OUTBOX_STATUS.PENDING },
      dispatchAttempts: { type: Number, default: 0 },
      lastError: { type: String, default: null },
      dispatchedAt: { type: Date, default: null },
    },
    { timestamps: true, versionKey: false },
  );
  outboxSchema.index({ status: 1, createdAt: 1 });

  // 9. AuditLogs
  const auditLogSchema = new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      actorEmail: { type: String, default: 'system' },
      actorRole: { type: String, default: 'SYSTEM' },
      action: { type: String, required: true },
      targetType: { type: String, required: true },
      targetId: { type: String, default: null },
      summary: { type: String, required: true },
      metadata: { type: Schema.Types.Mixed, default: {} },
      ipAddress: { type: String, default: null },
    },
    { timestamps: true, versionKey: false },
  );
  auditLogSchema.index({ organizationId: 1, createdAt: -1, _id: -1 });
  auditLogSchema.index({ organizationId: 1, action: 1, createdAt: -1 });

  return {
    User: getOrCreate('User', userSchema),
    Organization: getOrCreate('Organization', organizationSchema),
    Membership: getOrCreate('Membership', membershipSchema),
    Integration: getOrCreate('Integration', integrationSchema),
    Event: getOrCreate('Event', eventSchema),
    Delivery: getOrCreate('Delivery', deliverySchema),
    DeliveryAttempt: getOrCreate('DeliveryAttempt', deliveryAttemptSchema),
    Outbox: getOrCreate('Outbox', outboxSchema),
    AuditLog: getOrCreate('AuditLog', auditLogSchema),
  };
}

