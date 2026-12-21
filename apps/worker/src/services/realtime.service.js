import { CHANNELS } from '@relayops/shared/constants';
import { getRedisPublisher } from '../config/redis.js';
import { logger } from '../config/logger.js';

export async function publishRealtimeEvent(organizationId, event, data) {
  try {
    const pub = getRedisPublisher();
    if (pub.status !== 'ready') return;
    await pub.publish(
      CHANNELS.REALTIME,
      JSON.stringify({
        organizationId: String(organizationId),
        event,
        data,
        timestamp: new Date().toISOString(),
      }),
    );
  } catch (err) {
    logger.warn({ err: err.message, event }, 'Failed to publish realtime event');
  }
}

