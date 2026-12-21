import { CIRCUIT_STATE } from '@relayops/shared/constants';
import { env } from '../config/env.js';

/**
 * Evaluates whether a request is allowed to proceed through the circuit breaker.
 */
export function evaluateCircuit(circuitBreaker, now = Date.now()) {
  const cb = circuitBreaker || { state: CIRCUIT_STATE.CLOSED, failureCount: 0, nextAttemptAt: null };
  if (cb.state === CIRCUIT_STATE.OPEN) {
    const retryAt = cb.nextAttemptAt ? new Date(cb.nextAttemptAt).getTime() : 0;
    if (now < retryAt) {
      return {
        allowed: false,
        state: CIRCUIT_STATE.OPEN,
        waitMs: Math.max(1000, retryAt - now),
      };
    }
    return { allowed: true, state: CIRCUIT_STATE.HALF_OPEN, waitMs: 0 };
  }
  return { allowed: true, state: cb.state || CIRCUIT_STATE.CLOSED, waitMs: 0 };
}

export function computeNextCircuitOnSuccess(current) {
  return {
    state: CIRCUIT_STATE.CLOSED,
    failureCount: 0,
    successCount: (current?.successCount || 0) + 1,
    openedAt: null,
    nextAttemptAt: null,
    lastFailureAt: current?.lastFailureAt || null,
    lastSuccessAt: new Date(),
  };
}

export function computeNextCircuitOnFailure(current, threshold = env.CIRCUIT_BREAKER_THRESHOLD, cooldownMs = env.CIRCUIT_BREAKER_COOLDOWN_MS) {
  const now = new Date();
  const nextFailures = (current?.failureCount || 0) + 1;
  const shouldOpen = current?.state === CIRCUIT_STATE.HALF_OPEN || nextFailures >= threshold;

  return {
    state: shouldOpen ? CIRCUIT_STATE.OPEN : CIRCUIT_STATE.CLOSED,
    failureCount: nextFailures,
    successCount: current?.successCount || 0,
    openedAt: shouldOpen ? now : current?.openedAt || null,
    nextAttemptAt: shouldOpen ? new Date(now.getTime() + cooldownMs) : null,
    lastFailureAt: now,
    lastSuccessAt: current?.lastSuccessAt || null,
  };
}

