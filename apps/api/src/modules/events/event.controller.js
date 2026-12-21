import { sendSuccess } from '../../utils/ApiResponse.js';
import * as eventService from './event.service.js';

export async function list(req, res) {
  const result = await eventService.listEvents({
    organizationId: req.auth.organizationId,
    ...req.validatedQuery,
  });
  return sendSuccess(res, {
    message: 'Events fetched',
    data: result.items,
    meta: { nextCursor: result.nextCursor, hasMore: result.hasMore },
  });
}

export async function getById(req, res) {
  const event = await eventService.getEventById({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
  });
  return sendSuccess(res, { message: 'Event details fetched', data: event });
}

