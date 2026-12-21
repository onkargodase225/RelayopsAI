import { buildSignatureHeader, decryptSecret } from '@relayops/shared/crypto';
import { validateDestinationUrl } from '@relayops/shared/ssrf';
import { truncateText } from '@relayops/shared/redact';
import { env } from '../config/env.js';

const ALLOWED_RESPONSE_HEADERS = ['content-type', 'retry-after', 'x-request-id', 'date'];

export async function dispatchHttpRequest({ integration, event, attemptNumber }) {
  const startedAt = new Date();

  // Re-validate URL at delivery time to defend against DNS rebinding SSRF attacks.
  const urlCheck = await validateDestinationUrl(integration.destinationUrl, {
    allowPrivate: env.ALLOW_PRIVATE_DESTINATIONS,
  });
  if (!urlCheck.valid) {
    return {
      httpStatus: null,
      responseHeaders: {},
      responseBody: '',
      errorMessage: `SSRF guard blocked destination: ${urlCheck.reason}`,
      errorCode: 'SSRF_BLOCKED',
      latencyMs: Date.now() - startedAt.getTime(),
      startedAt,
      completedAt: new Date(),
    };
  }

  const rawPayload = JSON.stringify(event.payload);
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'RelayOps-AI-DeliveryWorker/1.0',
    'X-RelayOps-Event-Id': event.eventId,
    'X-RelayOps-Event-Type': event.eventType,
    'X-RelayOps-Attempt': String(attemptNumber),
  };

  // Decrypt custom headers
  for (const h of integration.customHeaders || []) {
    try {
      const value = decryptSecret(h.valueEncrypted, env.ENCRYPTION_KEY);
      // Prevent overriding reserved framing headers
      if (!['host', 'content-length', 'transfer-encoding'].includes(h.key.toLowerCase())) {
        headers[h.key] = value;
      }
    } catch {
      // Skip corrupted header silently rather than crashing whole worker
    }
  }

  // Sign outgoing webhook payload so destination can verify authenticity
  try {
    const signingSecret = decryptSecret(integration.signingSecretEncrypted, env.ENCRYPTION_KEY);
    headers['X-RelayOps-Signature'] = buildSignatureHeader(rawPayload, signingSecret);
  } catch {
    // Missing/corrupt secret won't silently leak anything
  }

  const timeoutMs = integration.retryConfig?.timeoutMs || env.DEFAULT_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(integration.destinationUrl, {
      method: integration.method || 'POST',
      headers,
      body: rawPayload,
      redirect: 'manual', // Prevent SSRF via open redirect to internal hosts
      signal: controller.signal,
    });

    const rawText = await response.text().catch(() => '');
    const responseHeaders = {};
    for (const key of ALLOWED_RESPONSE_HEADERS) {
      const val = response.headers.get(key);
      if (val) responseHeaders[key] = val;
    }

    const completedAt = new Date();
    return {
      httpStatus: response.status,
      responseHeaders,
      responseBody: truncateText(rawText, 4000),
      errorMessage: response.ok ? null : `HTTP ${response.status} ${response.statusText || ''}`.trim(),
      errorCode: response.ok ? null : `HTTP_${response.status}`,
      latencyMs: completedAt.getTime() - startedAt.getTime(),
      startedAt,
      completedAt,
    };
  } catch (err) {
    const completedAt = new Date();
    const isTimeout = err.name === 'AbortError';
    return {
      httpStatus: null,
      responseHeaders: {},
      responseBody: '',
      errorMessage: isTimeout
        ? `Request timed out after ${timeoutMs}ms`
        : err.cause?.message || err.message || 'Network delivery error',
      errorCode: isTimeout ? 'TIMEOUT' : err.cause?.code || err.code || 'NETWORK_ERROR',
      latencyMs: completedAt.getTime() - startedAt.getTime(),
      startedAt,
      completedAt,
    };
  } finally {
    clearTimeout(timeout);
  }
}

