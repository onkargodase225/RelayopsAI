import { AUDIT_ACTIONS } from '@relayops/shared/constants';
import { redactObject, redactString, truncateText } from '@relayops/shared/redact';
import { models } from '../../config/db.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { aiAnalysisResponseSchema } from './ai.validation.js';

const GEMINI_TIMEOUT_MS = 60_000;

export function classifyGeminiError({ httpStatus = null, errorStatus = '', errorMessage = '', err = null }) {
  if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
    return {
      code: 'TIMEOUT',
      reason: `Gemini API request timed out after ${GEMINI_TIMEOUT_MS / 1000}s.`,
    };
  }

  const normalizedStatus = String(errorStatus || '').toUpperCase();
  const normalizedMsg = String(errorMessage || err?.message || '').toLowerCase();

  if (
    httpStatus === 429 ||
    normalizedStatus === 'RESOURCE_EXHAUSTED' ||
    normalizedMsg.includes('quota') ||
    normalizedMsg.includes('rate limit')
  ) {
    return {
      code: 'QUOTA_EXCEEDED',
      reason: 'Gemini API quota or rate limit was exceeded.',
    };
  }

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    normalizedStatus === 'UNAUTHENTICATED' ||
    normalizedStatus === 'PERMISSION_DENIED' ||
    normalizedMsg.includes('api key') ||
    normalizedMsg.includes('api_key_invalid')
  ) {
    return {
      code: 'INVALID_API_KEY',
      reason: 'Gemini API key is invalid or lacks permission.',
    };
  }

  if (httpStatus === 404 || normalizedStatus === 'NOT_FOUND') {
    return {
      code: 'MODEL_UNAVAILABLE',
      reason: `Configured Gemini model "${env.GEMINI_MODEL}" was not found or is unavailable.`,
    };
  }

  if (httpStatus !== null) {
    return {
      code: 'HTTP_ERROR',
      reason: `Gemini API returned HTTP ${httpStatus}.`,
    };
  }

  return {
    code: 'REQUEST_FAILED',
    reason: 'Gemini API request failed.',
  };
}

function buildHeuristicFallback({
  status,
  httpStatus,
  lastError,
  integrationType,
  attempts,
  fallbackReason = null,
}) {
  const attemptsCount = attempts?.length || 0;
  let severity = 'MEDIUM';
  let summary = `Delivery encountered status "${status}".`;
  let possibleCauses = ['Destination service returned an unexpected response or was temporarily unreachable.'];
  let suggestedActions = [
    'Inspect the latest attempt response body and latency in Event Details.',
    'Confirm the destination URL is reachable and healthy, then replay the event.',
  ];

  if (httpStatus >= 500) {
    severity = 'HIGH';
    summary = `The ${integrationType} destination returned HTTP ${httpStatus} across ${attemptsCount} attempt(s).`;
    possibleCauses = [
      `Upstream ${integrationType} server encountered an unhandled exception.`,
      'Database or downstream dependency outage at the destination service.',
      'Temporary overload or deployment rollout causing transient 5xx responses.',
    ];
    suggestedActions = [
      'Check destination application logs around the failed attempt timestamps.',
      'Verify destination database/queue health and error rate metrics.',
      'Once recovered, click Replay Event to re-deliver without losing failure history.',
    ];
  } else if (httpStatus === 429) {
    severity = 'MEDIUM';
    summary = `The ${integrationType} destination rate-limited requests with HTTP 429.`;
    possibleCauses = [
      'Burst webhook traffic exceeded destination API rate quotas.',
      'Retry traffic overlapped with live traffic before Retry-After elapsed.',
    ];
    suggestedActions = [
      'Increase initial retry delay or lower worker concurrency for this destination.',
      'Verify whether the destination honors or sends a Retry-After header.',
    ];
  } else if (httpStatus >= 400 && httpStatus < 500) {
    severity = 'HIGH';
    summary = `Permanent client error HTTP ${httpStatus} prevented delivery to ${integrationType}.`;
    possibleCauses = [
      'Payload schema mismatch or missing required fields expected by the destination.',
      'Expired or misconfigured authentication header / API token.',
      'Incorrect destination endpoint path or HTTP method.',
    ];
    suggestedActions = [
      'Review the response body for validation error details and adjust integration headers/payload.',
      'Confirm the destination path, HTTP method, and authentication credentials.',
    ];
  } else if (lastError && /timeout|ECONNABORTED|aborted/i.test(lastError)) {
    severity = 'HIGH';
    summary = `Delivery timed out before the ${integrationType} destination responded.`;
    possibleCauses = [
      'Destination endpoint performs slow synchronous processing.',
      'Network latency or firewall packet drop between worker and destination.',
    ];
    suggestedActions = [
      'Ensure the destination acknowledges webhooks quickly and processes asynchronously.',
      'Review timeout configuration on the integration if processing genuinely requires more time.',
    ];
  } else if (lastError && /ECONNREFUSED|ENOTFOUND|circuit/i.test(lastError)) {
    severity = 'CRITICAL';
    summary = `Worker could not connect to the ${integrationType} destination (${redactString(lastError)}).`;
    possibleCauses = [
      'Destination server is down or refusing TCP connections.',
      'DNS hostname misconfiguration or circuit breaker opened after repeated failures.',
    ];
    suggestedActions = [
      'Verify the destination host is running and accessible from the worker network.',
      'Use Test Connectivity on the integration page once the server recovers.',
    ];
  } else if (status === 'DELIVERED') {
    severity = 'LOW';
    summary = `Delivery succeeded with HTTP ${httpStatus || 200} after ${attemptsCount} attempt(s).`;
    possibleCauses = ['No active failure detected.'];
    suggestedActions = ['No recovery action required. Continue monitoring latency trends.'];
  }

  return {
    summary,
    possibleCauses,
    suggestedActions,
    severity,
    provider: 'heuristic-fallback',
    note: env.GEMINI_API_KEY
      ? `${fallbackReason || 'Gemini API was unavailable.'} Showing deterministic fallback diagnosis.`
      : 'GEMINI_API_KEY is not configured; showing deterministic diagnostic analysis.',
    analyzedAt: new Date().toISOString(),
  };
}

export async function callGeminiJson(promptText, { timeoutMs = GEMINI_TIMEOUT_MS } = {}) {
  if (!env.GEMINI_API_KEY) {
    return { result: null, error: null };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.GEMINI_MODEL,
  )}:generateContent`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      let errorStatus = '';
      let errorMessage = '';
      try {
        const errBody = await response.json();
        errorStatus = errBody?.error?.status || '';
        errorMessage = redactString(errBody?.error?.message || '');
      } catch {
        // Ignore non-JSON error body
      }
      const classified = classifyGeminiError({
        httpStatus: response.status,
        errorStatus,
        errorMessage,
      });
      logger.warn(
        {
          model: env.GEMINI_MODEL,
          httpStatus: response.status,
          errorCode: classified.code,
          reason: classified.reason,
        },
        'Gemini analysis failed; falling back to heuristic analyzer',
      );
      return { result: null, error: classified };
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      const classified = { code: 'EMPTY_RESPONSE', reason: 'Gemini API returned an empty response.' };
      logger.warn({ model: env.GEMINI_MODEL, errorCode: classified.code }, 'Gemini returned empty response');
      return { result: null, error: classified };
    }

    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/, '');
    const parsedJson = JSON.parse(cleaned);
    const validated = aiAnalysisResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      const classified = {
        code: 'INVALID_RESPONSE',
        reason: 'Gemini API response did not match the expected JSON schema.',
      };
      logger.warn({ model: env.GEMINI_MODEL, errorCode: classified.code }, 'Gemini response failed schema check');
      return { result: null, error: classified };
    }

    return {
      result: {
        ...validated.data,
        provider: `gemini:${env.GEMINI_MODEL}`,
        analyzedAt: new Date().toISOString(),
      },
      error: null,
    };
  } catch (err) {
    const classified = classifyGeminiError({ err });
    logger.warn(
      {
        model: env.GEMINI_MODEL,
        errorCode: classified.code,
        reason: classified.reason,
      },
      'Gemini analysis failed; falling back to heuristic analyzer',
    );
    return { result: null, error: classified };
  } finally {
    clearTimeout(timeout);
  }
}

export async function analyzeDeliveryFailure({ organizationId, deliveryId, question, actor, ipAddress }) {
  const delivery = await models.Delivery.findOne({ _id: deliveryId, organizationId })
    .populate('integrationId', 'name type method retryConfig circuitBreaker')
    .lean();
  if (!delivery) throw ApiError.notFound('Delivery not found');

  const attempts = await models.DeliveryAttempt.find({
    organizationId,
    deliveryId: delivery._id,
  })
    .sort({ attemptNumber: 1 })
    .limit(10)
    .lean();

  const redactedContext = redactObject({
    integrationName: delivery.integrationId?.name || 'Unknown',
    integrationType: delivery.integrationId?.type || 'REST_API',
    httpMethod: delivery.integrationId?.method || 'POST',
    circuitBreakerState: delivery.integrationId?.circuitBreaker?.state || 'CLOSED',
    eventType: delivery.eventType,
    deliveryStatus: delivery.status,
    attemptCount: delivery.attemptCount,
    maxAttempts: delivery.maxAttempts,
    lastHttpStatus: delivery.lastHttpStatus,
    lastLatencyMs: delivery.lastLatencyMs,
    lastError: delivery.lastError,
    attempts: attempts.map((a) => ({
      attemptNumber: a.attemptNumber,
      httpStatus: a.httpStatus,
      outcome: a.outcome,
      latencyMs: a.latencyMs,
      errorMessage: a.errorMessage,
      responseSnippet: truncateText(a.responseBody, 400),
    })),
  });

  const prompt = [
    'You are RelayOps AI, a senior backend reliability engineer analyzing a webhook delivery failure.',
    'Respond ONLY with a valid JSON object matching this exact schema:',
    '{"summary": string, "possibleCauses": string[], "suggestedActions": string[], "severity": "LOW"|"MEDIUM"|"HIGH"|"CRITICAL"}',
    'Never suggest executing destructive commands automatically. Be concise, accurate, and grounded strictly in the provided redacted context.',
    question ? `User question: ${redactString(question)}` : '',
    `Redacted delivery context:\n${JSON.stringify(redactedContext, null, 2)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const geminiOutcome = await callGeminiJson(prompt);
  const aiResult =
    geminiOutcome.result ||
    buildHeuristicFallback({
      status: delivery.status,
      httpStatus: delivery.lastHttpStatus,
      lastError: delivery.lastError,
      integrationType: delivery.integrationId?.type || 'REST_API',
      attempts,
      fallbackReason: geminiOutcome.error?.reason || null,
    });

  await models.Delivery.updateOne(
    { _id: delivery._id, organizationId },
    {
      $set: {
        aiAnalysis: {
          summary: aiResult.summary,
          possibleCauses: aiResult.possibleCauses,
          suggestedActions: aiResult.suggestedActions,
          severity: aiResult.severity,
          provider: aiResult.provider,
          analyzedAt: new Date(aiResult.analyzedAt),
        },
      },
    },
  );

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.AI_ANALYSIS_REQUESTED,
    targetType: 'Delivery',
    targetId: delivery._id,
    summary: `Requested AI analysis for event ${delivery.eventId} (${aiResult.provider})`,
    metadata: { severity: aiResult.severity, provider: aiResult.provider },
    ipAddress,
  });

  return aiResult;
}

export async function askAssistant({ organizationId, question, integrationId, actor, ipAddress }) {
  const filter = { organizationId, status: { $in: ['FAILED', 'DEAD_LETTER'] } };
  if (integrationId) filter.integrationId = integrationId;

  const [recentFailures, integrations] = await Promise.all([
    models.Delivery.find(filter)
      .populate('integrationId', 'name type circuitBreaker')
      .sort({ updatedAt: -1 })
      .limit(10)
      .lean(),
    models.Integration.find({ organizationId })
      .select('name type status circuitBreaker')
      .lean(),
  ]);

  const context = redactObject({
    integrations: integrations.map((i) => ({
      name: i.name,
      type: i.type,
      status: i.status,
      circuitState: i.circuitBreaker?.state || 'CLOSED',
      failureCount: i.circuitBreaker?.failureCount || 0,
    })),
    recentFailures: recentFailures.map((f) => ({
      eventId: f.eventId,
      eventType: f.eventType,
      integration: f.integrationId?.name,
      status: f.status,
      httpStatus: f.lastHttpStatus,
      error: f.lastError,
      attempts: f.attemptCount,
      updatedAt: f.updatedAt,
    })),
  });

  const prompt = [
    'You are RelayOps AI, an observability assistant for webhook integrations.',
    'Answer the user question strictly from the redacted organization summary below.',
    'Respond ONLY with a valid JSON object matching:',
    '{"summary": string, "possibleCauses": string[], "suggestedActions": string[], "severity": "LOW"|"MEDIUM"|"HIGH"|"CRITICAL"}',
    `Question: ${redactString(question)}`,
    `Context:\n${JSON.stringify(context, null, 2)}`,
  ].join('\n\n');

  const geminiOutcome = await callGeminiJson(prompt);
  const result =
    geminiOutcome.result ||
    buildHeuristicFallback({
      status: recentFailures[0]?.status || 'DELIVERED',
      httpStatus: recentFailures[0]?.lastHttpStatus || null,
      lastError: recentFailures[0]?.lastError || null,
      integrationType: recentFailures[0]?.integrationId?.type || 'REST_API',
      attempts: recentFailures,
      fallbackReason: geminiOutcome.error?.reason || null,
    });

  await recordAuditLog({
    organizationId,
    actor,
    action: AUDIT_ACTIONS.AI_ANALYSIS_REQUESTED,
    targetType: 'Organization',
    targetId: organizationId,
    summary: `Asked AI assistant: "${truncateText(redactString(question), 80)}"`,
    metadata: { provider: result.provider, failureCountSeen: recentFailures.length },
    ipAddress,
  });

  return {
    ...result,
    failuresAnalyzed: recentFailures.length,
  };
}

