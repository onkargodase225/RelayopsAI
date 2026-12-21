import mongoose from 'mongoose';
import { models } from '../../config/db.js';
import { getCache, setCache } from '../../config/redis.js';

export async function getOverviewAnalytics(organizationId) {
  const cacheKey = `analytics:${organizationId}:overview`;
  const cached = await getCache(cacheKey);
  if (cached) return { ...cached, cached: true };

  const orgObjectId = new mongoose.Types.ObjectId(organizationId);
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    totalEvents,
    deliverySummary,
    retryAgg,
    integrations,
    integrationStats,
    recentFailures,
  ] = await Promise.all([
    models.Event.countDocuments({ organizationId: orgObjectId }),
    models.Delivery.aggregate([
      { $match: { organizationId: orgObjectId } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          avgLatencyMs: { $avg: '$lastLatencyMs' },
        },
      },
    ]),
    models.DeliveryAttempt.aggregate([
      { $match: { organizationId: orgObjectId, attemptNumber: { $gt: 1 } } },
      { $count: 'retries' },
    ]),
    models.Integration.find({ organizationId: orgObjectId })
      .select('name type status destinationUrl circuitBreaker')
      .sort({ createdAt: -1 })
      .lean(),
    models.Delivery.aggregate([
      { $match: { organizationId: orgObjectId, createdAt: { $gte: since24h } } },
      {
        $group: {
          _id: '$integrationId',
          total: { $sum: 1 },
          delivered: { $sum: { $cond: [{ $eq: ['$status', 'DELIVERED'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $in: ['$status', ['FAILED', 'DEAD_LETTER']] }, 1, 0] } },
          avgLatencyMs: { $avg: '$lastLatencyMs' },
        },
      },
    ]),
    models.Delivery.find({
      organizationId: orgObjectId,
      status: { $in: ['FAILED', 'DEAD_LETTER'] },
    })
      .populate('integrationId', 'name type')
      .sort({ updatedAt: -1 })
      .limit(8)
      .lean(),
  ]);

  let delivered = 0;
  let failed = 0;
  let deadLetter = 0;
  let pending = 0;
  let latencyWeightedSum = 0;
  let latencyCount = 0;

  for (const row of deliverySummary) {
    if (row._id === 'DELIVERED') delivered += row.count;
    else if (row._id === 'FAILED') failed += row.count;
    else if (row._id === 'DEAD_LETTER') deadLetter += row.count;
    else pending += row.count;

    if (row.avgLatencyMs !== null && row.avgLatencyMs !== undefined) {
      latencyWeightedSum += row.avgLatencyMs * row.count;
      latencyCount += row.count;
    }
  }

  const totalDeliveries = delivered + failed + deadLetter + pending;
  const completedDeliveries = delivered + failed + deadLetter;
  const successRate =
    completedDeliveries > 0 ? Number(((delivered / completedDeliveries) * 100).toFixed(1)) : 100;
  const avgLatencyMs = latencyCount > 0 ? Math.round(latencyWeightedSum / latencyCount) : 0;
  const retryCount = retryAgg[0]?.retries || 0;

  const statMap = new Map(integrationStats.map((s) => [String(s._id), s]));
  const integrationHealth = integrations.map((intg) => {
    const s = statMap.get(String(intg._id));
    const rate = s && s.total > 0 ? Number(((s.delivered / s.total) * 100).toFixed(1)) : 100;
    return {
      id: String(intg._id),
      name: intg.name,
      type: intg.type,
      status: intg.status,
      circuitState: intg.circuitBreaker?.state || 'CLOSED',
      deliveries24h: s?.total || 0,
      failed24h: s?.failed || 0,
      successRate: rate,
      avgLatencyMs: s?.avgLatencyMs ? Math.round(s.avgLatencyMs) : 0,
    };
  });

  const payload = {
    summary: {
      totalEvents,
      totalDeliveries,
      delivered,
      failed: failed + deadLetter,
      deadLetter,
      pending,
      retryCount,
      successRate,
      avgLatencyMs,
      activeIntegrations: integrations.filter((i) => i.status === 'ACTIVE').length,
    },
    integrationHealth,
    recentFailures: recentFailures.map((f) => ({
      id: String(f._id),
      eventRefId: String(f.eventRefId),
      eventId: f.eventId,
      eventType: f.eventType,
      status: f.status,
      lastHttpStatus: f.lastHttpStatus,
      lastError: f.lastError,
      attemptCount: f.attemptCount,
      updatedAt: f.updatedAt,
      integration: f.integrationId
        ? { id: String(f.integrationId._id), name: f.integrationId.name, type: f.integrationId.type }
        : null,
    })),
    cached: false,
  };

  await setCache(cacheKey, payload, 15);
  return payload;
}

export async function getDeliveryTrends({ organizationId, range = '24h', integrationId }) {
  const cacheKey = `analytics:${organizationId}:trends:${range}:${integrationId || 'all'}`;
  const cached = await getCache(cacheKey);
  if (cached) return cached;

  const now = new Date();
  let startTime;
  let bucketCount;
  let stepMs;
  let formatLabel;

  if (range === '24h') {
    bucketCount = 12;
    stepMs = 2 * 60 * 60 * 1000;
    startTime = new Date(now.getTime() - bucketCount * stepMs);
    formatLabel = (d) => `${String(d.getHours()).padStart(2, '0')}:00`;
  } else if (range === '7d') {
    bucketCount = 7;
    stepMs = 24 * 60 * 60 * 1000;
    startTime = new Date(now.getTime() - bucketCount * stepMs);
    formatLabel = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } else {
    bucketCount = 15;
    stepMs = 2 * 24 * 60 * 60 * 1000;
    startTime = new Date(now.getTime() - bucketCount * stepMs);
    formatLabel = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  const match = {
    organizationId: new mongoose.Types.ObjectId(organizationId),
    createdAt: { $gte: startTime },
  };
  if (integrationId) {
    match.integrationId = new mongoose.Types.ObjectId(integrationId);
  }

  const docs = await models.Delivery.find(match)
    .select('status lastLatencyMs createdAt')
    .lean();

  const buckets = Array.from({ length: bucketCount }, (_, idx) => {
    const start = new Date(startTime.getTime() + idx * stepMs);
    return {
      label: formatLabel(start),
      timestamp: start.toISOString(),
      delivered: 0,
      failed: 0,
      pending: 0,
      latencySum: 0,
      latencyCount: 0,
    };
  });

  for (const doc of docs) {
    const offset = new Date(doc.createdAt).getTime() - startTime.getTime();
    const index = Math.min(bucketCount - 1, Math.max(0, Math.floor(offset / stepMs)));
    const bucket = buckets[index];
    if (doc.status === 'DELIVERED') bucket.delivered += 1;
    else if (doc.status === 'FAILED' || doc.status === 'DEAD_LETTER') bucket.failed += 1;
    else bucket.pending += 1;

    if (typeof doc.lastLatencyMs === 'number') {
      bucket.latencySum += doc.lastLatencyMs;
      bucket.latencyCount += 1;
    }
  }

  const result = buckets.map((b) => ({
    label: b.label,
    timestamp: b.timestamp,
    delivered: b.delivered,
    failed: b.failed,
    pending: b.pending,
    avgLatencyMs: b.latencyCount > 0 ? Math.round(b.latencySum / b.latencyCount) : 0,
  }));

  await setCache(cacheKey, result, 20);
  return result;
}

