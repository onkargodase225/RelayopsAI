import { Server } from 'socket.io';
import { CHANNELS } from '@relayops/shared/constants';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getRedisSubscriber } from '../config/redis.js';
import { verifyAccessToken } from '../middlewares/auth.middleware.js';
import { models } from '../config/db.js';

let io = null;

export function getIO() {
  return io;
}

export function emitToOrganization(organizationId, eventName, payload) {
  if (!io || !organizationId) return;
  io.to(`org:${String(organizationId)}`).emit(eventName, payload);
}

export function initializeSocketServer(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : origin;
        if (
          !normalizedOrigin ||
          env.clientOrigins.includes(normalizedOrigin) ||
          env.clientOrigins.includes('*')
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : null);
      if (!token) return next(new Error('Unauthorized'));

      const decoded = verifyAccessToken(token);
      const membership = await models.Membership.findOne({
        userId: decoded.sub,
        organizationId: decoded.orgId,
      })
        .select('role organizationId')
        .lean();

      if (!membership) return next(new Error('Forbidden'));

      socket.data.userId = String(decoded.sub);
      socket.data.organizationId = String(membership.organizationId);
      socket.data.role = membership.role;
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const room = `org:${socket.data.organizationId}`;
    socket.join(room);
    logger.debug({ socketId: socket.id, room }, 'Socket client joined org room');

    socket.on('disconnect', () => {
      logger.debug({ socketId: socket.id, room }, 'Socket client disconnected');
    });
  });

  // Subscribe to worker realtime broadcasts over Redis Pub/Sub
  subscribeToWorkerEvents().catch((err) => {
    logger.warn({ err: err.message }, 'Socket Redis bridge unavailable; local events still active');
  });

  return io;
}

async function subscribeToWorkerEvents() {
  const subscriber = getRedisSubscriber();
  if (subscriber.status === 'wait') {
    await subscriber.connect();
  }
  await subscriber.subscribe(CHANNELS.REALTIME);
  subscriber.on('message', (channel, message) => {
    if (channel !== CHANNELS.REALTIME) return;
    try {
      const parsed = JSON.parse(message);
      if (parsed?.organizationId && parsed?.event) {
        emitToOrganization(parsed.organizationId, parsed.event, parsed.data);
      }
    } catch (err) {
      logger.warn({ err: err.message }, 'Malformed realtime pub/sub payload');
    }
  });
  logger.info({ channel: CHANNELS.REALTIME }, 'Subscribed to worker realtime channel');
}

export async function closeSocketServer() {
  if (io) {
    await new Promise((resolve) => io.close(() => resolve()));
    io = null;
  }
}

