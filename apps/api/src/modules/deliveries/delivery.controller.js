import { sendSuccess } from '../../utils/ApiResponse.js';
import * as deliveryService from './delivery.service.js';

export async function list(req, res) {
  const result = await deliveryService.listDeliveries({
    organizationId: req.auth.organizationId,
    ...req.validatedQuery,
  });
  return sendSuccess(res, {
    message: 'Deliveries fetched',
    data: result.items,
    meta: { nextCursor: result.nextCursor, hasMore: result.hasMore },
  });
}

export async function getById(req, res) {
  const delivery = await deliveryService.getDeliveryById({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
  });
  return sendSuccess(res, { message: 'Delivery details fetched', data: delivery });
}

export async function replay(req, res) {
  const result = await deliveryService.replayDelivery({
    organizationId: req.auth.organizationId,
    id: req.validatedParams.id,
    actor: req.auth,
    ipAddress: req.ip,
  });
  return sendSuccess(res, {
    statusCode: 202,
    message: 'Replay delivery created and queued',
    data: result,
  });
}

