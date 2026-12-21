import { models } from '../../config/db.js';
import { buildCursorFilter, encodeCursor } from '../../utils/pagination.js';
import { logger } from '../../config/logger.js';

export async function recordAuditLog({
  organizationId,
  actor = null,
  action,
  targetType,
  targetId = null,
  summary,
  metadata = {},
  ipAddress = null,
}) {
  try {
    await models.AuditLog.create({
      organizationId,
      actorId: actor?.userId || null,
      actorEmail: actor?.email || 'system',
      actorRole: actor?.role || 'SYSTEM',
      action,
      targetType,
      targetId: targetId ? String(targetId) : null,
      summary,
      metadata,
      ipAddress,
    });
  } catch (err) {
    logger.warn({ err: err.message, action }, 'Failed to write audit log');
  }
}

export async function listAuditLogs({ organizationId, action, targetType, limit, cursor }) {
  const filter = { organizationId };
  if (action) filter.action = action;
  if (targetType) filter.targetType = targetType;

  const cursorFilter = buildCursorFilter(cursor);
  if (cursorFilter) Object.assign(filter, cursorFilter);

  const items = await models.AuditLog.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore ? encodeCursor(page[page.length - 1]) : null;

  return { items: page, nextCursor, hasMore };
}

