import { sendSuccess } from '../../utils/ApiResponse.js';
import { ingestWebhook } from './webhook.service.js';

export async function receive(req, res) {
  const signatureHeader =
    req.headers['x-relayops-signature'] || req.headers['x-webhook-signature'] || '';

  const result = await ingestWebhook({
    integrationId: req.validatedParams.integrationId,
    rawBody: req.rawBody,
    signatureHeader,
    headers: req.headers,
    payload: req.validatedBody,
  });

  if (result.duplicate) {
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Duplicate event ignored (idempotent acknowledgement)',
      data: result,
    });
  }

  return sendSuccess(res, {
    statusCode: 202,
    message: result.queued
      ? 'Webhook accepted and queued for delivery'
      : 'Webhook persisted durably; dispatch scheduled via outbox',
    data: result,
  });
}

