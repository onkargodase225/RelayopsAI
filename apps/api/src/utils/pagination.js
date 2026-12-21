import mongoose from 'mongoose';

/**
 * Encodes a (createdAt, _id) pair into an opaque base64url cursor for stable pagination.
 */
export function encodeCursor(doc) {
  if (!doc) return null;
  const payload = {
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    id: String(doc._id),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  if (!cursor || typeof cursor !== 'string') return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    const date = new Date(parsed.createdAt);
    if (Number.isNaN(date.getTime()) || !mongoose.Types.ObjectId.isValid(parsed.id)) {
      return null;
    }
    return { createdAt: date, id: new mongoose.Types.ObjectId(parsed.id) };
  } catch {
    return null;
  }
}

export function buildCursorFilter(cursor) {
  const decoded = decodeCursor(cursor);
  if (!decoded) return null;
  return {
    $or: [
      { createdAt: { $lt: decoded.createdAt } },
      { createdAt: decoded.createdAt, _id: { $lt: decoded.id } },
    ],
  };
}

export function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

