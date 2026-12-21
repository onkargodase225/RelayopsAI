import {
  classifyOutcome,
  parseRetryAfterMs,
  calculateBackoffDelayMs,
} from '../src/services/retryPolicy.service.js';
import {
  evaluateCircuit,
  computeNextCircuitOnFailure,
  computeNextCircuitOnSuccess,
} from '../src/services/circuitBreaker.service.js';
import {
  encryptSecret,
  decryptSecret,
  buildSignatureHeader,
  verifyWebhookSignature,
} from '@relayops/shared/crypto';
import { isPrivateOrReservedIp, validateDestinationUrlSyntax } from '@relayops/shared/ssrf';
import { redactObject, redactString } from '@relayops/shared/redact';
import { CIRCUIT_STATE } from '@relayops/shared/constants';

describe('Retry Policy', () => {
  test('classifies 2xx as SUCCESS', () => {
    expect(classifyOutcome({ httpStatus: 200 })).toBe('SUCCESS');
    expect(classifyOutcome({ httpStatus: 204 })).toBe('SUCCESS');
  });

  test('classifies 5xx, 429, 408 and network errors as RETRYABLE_FAILURE', () => {
    expect(classifyOutcome({ httpStatus: 500 })).toBe('RETRYABLE_FAILURE');
    expect(classifyOutcome({ httpStatus: 503 })).toBe('RETRYABLE_FAILURE');
    expect(classifyOutcome({ httpStatus: 429 })).toBe('RETRYABLE_FAILURE');
    expect(classifyOutcome({ httpStatus: 408 })).toBe('RETRYABLE_FAILURE');
    expect(classifyOutcome({ httpStatus: null, errorCode: 'TIMEOUT' })).toBe('RETRYABLE_FAILURE');
  });

  test('classifies permanent 4xx and SSRF_BLOCKED as PERMANENT_FAILURE', () => {
    expect(classifyOutcome({ httpStatus: 400 })).toBe('PERMANENT_FAILURE');
    expect(classifyOutcome({ httpStatus: 401 })).toBe('PERMANENT_FAILURE');
    expect(classifyOutcome({ httpStatus: 404 })).toBe('PERMANENT_FAILURE');
    expect(classifyOutcome({ httpStatus: null, errorCode: 'SSRF_BLOCKED' })).toBe('PERMANENT_FAILURE');
  });

  test('parses Retry-After header in seconds', () => {
    expect(parseRetryAfterMs('5')).toBe(5000);
    expect(parseRetryAfterMs(null)).toBeNull();
  });

  test('calculates exponential backoff with jitter and respects Retry-After', () => {
    const d1 = calculateBackoffDelayMs({ attemptNumber: 1, initialDelayMs: 2000, randomFn: () => 1 });
    const d2 = calculateBackoffDelayMs({ attemptNumber: 2, initialDelayMs: 2000, randomFn: () => 1 });
    expect(d1).toBe(2000);
    expect(d2).toBe(4000);

    const ra = calculateBackoffDelayMs({ attemptNumber: 1, retryAfterHeader: '7', maxDelayMs: 60000 });
    expect(ra).toBe(7000);
  });
});

describe('Circuit Breaker', () => {
  test('opens after reaching failure threshold and blocks requests during cooldown', () => {
    let cb = { state: CIRCUIT_STATE.CLOSED, failureCount: 0 };
    cb = computeNextCircuitOnFailure(cb, 3, 30000);
    cb = computeNextCircuitOnFailure(cb, 3, 30000);
    expect(cb.state).toBe(CIRCUIT_STATE.CLOSED);

    cb = computeNextCircuitOnFailure(cb, 3, 30000);
    expect(cb.state).toBe(CIRCUIT_STATE.OPEN);

    const blocked = evaluateCircuit(cb, Date.now());
    expect(blocked.allowed).toBe(false);
    expect(blocked.state).toBe(CIRCUIT_STATE.OPEN);

    const halfOpen = evaluateCircuit(cb, Date.now() + 31000);
    expect(halfOpen.allowed).toBe(true);
    expect(halfOpen.state).toBe(CIRCUIT_STATE.HALF_OPEN);

    const closed = computeNextCircuitOnSuccess(cb);
    expect(closed.state).toBe(CIRCUIT_STATE.CLOSED);
    expect(closed.failureCount).toBe(0);
  });
});

describe('Shared Security Utilities (Crypto, SSRF, Redaction)', () => {
  test('AES-256-GCM encrypt/decrypt roundtrip', () => {
    const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const encrypted = encryptSecret('whsec_super_secret', key);
    expect(encrypted).not.toContain('whsec_super_secret');
    expect(decryptSecret(encrypted, key)).toBe('whsec_super_secret');
  });

  test('HMAC-SHA256 signature verification accepts valid and rejects tampered/expired', () => {
    const secret = 'whsec_test_12345';
    const body = JSON.stringify({ eventId: 'evt_1', eventType: 'order.created', data: {} });
    const now = Math.floor(Date.now() / 1000);
    const header = buildSignatureHeader(body, secret, now);

    expect(verifyWebhookSignature({ rawBody: body, secret, signatureHeader: header, nowSeconds: now }).valid).toBe(true);
    expect(verifyWebhookSignature({ rawBody: body + ' ', secret, signatureHeader: header, nowSeconds: now }).valid).toBe(false);
    expect(verifyWebhookSignature({ rawBody: body, secret, signatureHeader: header, nowSeconds: now + 999, toleranceSeconds: 300 }).valid).toBe(false);
  });

  test('SSRF guard blocks private/loopback/metadata IPs and localhost', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);

    expect(validateDestinationUrlSyntax('http://localhost:8080/hook').valid).toBe(false);
    expect(validateDestinationUrlSyntax('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateDestinationUrlSyntax('ftp://example.com/hook').valid).toBe(false);
    expect(validateDestinationUrlSyntax('https://api.example.com/webhooks').valid).toBe(true);
    expect(validateDestinationUrlSyntax('http://localhost:4001/hook', { allowPrivate: true }).valid).toBe(true);
  });

  test('redacts secrets and tokens before logging or AI context generation', () => {
    const redacted = redactObject({
      authorization: 'Bearer abc.def.ghi',
      apiKey: 'secret_123',
      nested: { note: 'leaked whsec_1234567890abcdef' },
      ok: 'keep-me',
    });
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.apiKey).toBe('[REDACTED]');
    expect(redacted.nested.note).toContain('[REDACTED]');
    expect(redacted.ok).toBe('keep-me');
    expect(redactString('Bearer eyJhbGciOiJIUzI1NiJ9')).toBe('[REDACTED]');
  });
});

