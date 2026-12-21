import { models } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { buildCursorFilter, encodeCursor } from '../../utils/pagination.js';

export async function listEvents({
  organizationId,
  search,
  integrationId,
  status,
  eventType,
  from,
  to,
  limit,
  cursor,
}) {
  const filter = { organizationId };

  if (integrationId) filter.integrationId = integrationId;
  if (status) filter.status = status;
  if (eventType) filter.eventType = eventType;

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { eventId: { $regex: escaped, $options: 'i' } },
      { eventType: { $regex: escaped, $options: 'i' } },
    ];
  }

  if (from || to) {
    filter.createdAt = {};
    if (from) {
      const fromDate = new Date(from);
      if (!Number.isNaN(fromDate.getTime())) filter.createdAt.$gte = fromDate;
    }
    if (to) {
      const toDate = new Date(to);
      if (!Number.isNaN(toDate.getTime())) filter.createdAt.$lte = toDate;
    }
    if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
  }

  const cursorFilter = buildCursorFilter(cursor);
  if (cursorFilter) {
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, cursorFilter];
      delete filter.$or;
    } else {
      Object.assign(filter, cursorFilter);
    }
  }

  const items = await models.Event.find(filter)
    .populate('integrationId', 'name type destinationUrl status')
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore ? encodeCursor(page[page.length - 1]) : null;

  return {
    items: page.map((item) => ({
      id: String(item._id),
      eventId: item.eventId,
      eventType: item.eventType,
      status: item.status,
      integration: item.integrationId
        ? {
            id: String(item.integrationId._id),
            name: item.integrationId.name,
            type: item.integrationId.type,
            destinationUrl: item.integrationId.destinationUrl,
            status: item.integrationId.status,
          }
        : null,
      latestDeliveryId: item.latestDeliveryId ? String(item.latestDeliveryId) : null,
      lastHttpStatus: item.lastHttpStatus,
      lastLatencyMs: item.lastLatencyMs,
      attemptCount: item.attemptCount,
      receivedAt: item.receivedAt,
      deliveredAt: item.deliveredAt,
      createdAt: item.createdAt,
    })),
    nextCursor,
    hasMore,
  };
}

export async function getEventById({ organizationId, id }) {
  const event = await models.Event.findOne({ _id: id, organizationId })
    .populate('integrationId', 'name type destinationUrl method status retryConfig circuitBreaker')
    .lean();
  if (!event) throw ApiError.notFound('Event not found');

  const deliveries = await models.Delivery.find({ organizationId, eventRefId: event._id })
    .sort({ createdAt: -1 })
    .lean();

  const deliveryIds = deliveries.map((d) => d._id);
  const attempts = await models.DeliveryAttempt.find({
    organizationId,
    deliveryId: { $in: deliveryIds },
  })
    .sort({ attemptNumber: 1 })
    .lean();

  const attemptsByDelivery = new Map();
  for (const a of attempts) {
    const key = String(a.deliveryId);
    if (!attemptsByDelivery.has(key)) attemptsByDelivery.set(key, []);
    attemptsByDelivery.get(key).push({
      id: String(a._id),
      attemptNumber: a.attemptNumber,
      requestUrl: a.requestUrl,
      requestMethod: a.requestMethod,
      httpStatus: a.httpStatus,
      responseHeaders: a.responseHeaders,
      responseBody: a.responseBody,
      errorMessage: a.errorMessage,
      errorCode: a.errorCode,
      latencyMs: a.latencyMs,
      outcome: a.outcome,
      retryDelayMs: a.retryDelayMs,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
    });
  }

  return {
    id: String(event._id),
    eventId: event.eventId,
    eventType: event.eventType,
    status: event.status,
    payload: event.payload,
    headers: event.headers,
    lastHttpStatus: event.lastHttpStatus,
    lastLatencyMs: event.lastLatencyMs,
    attemptCount: event.attemptCount,
    latestDeliveryId: event.latestDeliveryId ? String(event.latestDeliveryId) : null,
    receivedAt: event.receivedAt,
    deliveredAt: event.deliveredAt,
    createdAt: event.createdAt,
    integration: event.integrationId
      ? {
          id: String(event.integrationId._id),
          name: event.integrationId.name,
          type: event.integrationId.type,
          destinationUrl: event.integrationId.destinationUrl,
          method: event.integrationId.method,
          status: event.integrationId.status,
          retryConfig: event.integrationId.retryConfig,
          circuitBreaker: event.integrationId.circuitBreaker,
        }
      : null,
    deliveries: deliveries.map((d) => ({
      id: String(d._id),
      trigger: d.trigger,
      replayedFromDeliveryId: d.replayedFromDeliveryId ? String(d.replayedFromDeliveryId) : null,
      status: d.status,
      attemptCount: d.attemptCount,
      maxAttempts: d.maxAttempts,
      lastHttpStatus: d.lastHttpStatus,
      lastLatencyMs: d.lastLatencyMs,
      lastError: d.lastError,
      nextRetryAt: d.nextRetryAt,
      completedAt: d.completedAt,
      createdAt: d.createdAt,
      aiAnalysis: d.aiAnalysis?.summary ? d.aiAnalysis : null,
      attempts: attemptsByDelivery.get(String(d._id)) || [],
    })),
  };
}

