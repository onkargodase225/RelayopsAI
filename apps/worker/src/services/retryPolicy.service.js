/**
 * Classifies HTTP/network errors and computes exponential backoff with jitter.
 * Honors Retry-After headers for HTTP 429 and 503 responses.
 */
export function classifyOutcome({ httpStatus, errorCode }) {
  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300) {
    return 'SUCCESS';
  }
  if (httpStatus === 429 || httpStatus === 408) {
    return 'RETRYABLE_FAILURE';
  }
  if (httpStatus !== null && httpStatus >= 500 && httpStatus < 600) {
    return 'RETRYABLE_FAILURE';
  }
  if (httpStatus !== null && httpStatus >= 400 && httpStatus < 500) {
    return 'PERMANENT_FAILURE';
  }
  // Network/DNS/timeout errors without HTTP response
  if (errorCode === 'SSRF_BLOCKED') {
    return 'PERMANENT_FAILURE';
  }
  return 'RETRYABLE_FAILURE';
}

export function parseRetryAfterMs(retryAfterHeader) {
  if (!retryAfterHeader) return null;
  const trimmed = String(retryAfterHeader).trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

export function calculateBackoffDelayMs({
  attemptNumber,
  initialDelayMs = 2000,
  maxDelayMs = 60000,
  retryAfterHeader = null,
  randomFn = Math.random,
}) {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  if (retryAfterMs !== null) {
    return Math.min(Math.max(retryAfterMs, 500), maxDelayMs);
  }

  // Exponential backoff with full jitter to avoid thundering herds
  const expDelay = Math.min(initialDelayMs * 2 ** Math.max(0, attemptNumber - 1), maxDelayMs);
  const half = expDelay * 0.5;
  const jitter = half * randomFn();
  return Math.round(half + jitter);
}

