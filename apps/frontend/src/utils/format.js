import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatLatency(ms) {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatNumber(value) {
  return new Intl.NumberFormat().format(value ?? 0);
}

export function getStatusMeta(status) {
  switch (String(status || '').toUpperCase()) {
    case 'DELIVERED':
    case 'ACTIVE':
    case 'SUCCESS':
    case 'CLOSED':
      return {
        label: status,
        variant: 'emerald',
        dot: 'bg-emerald-400',
      };
    case 'FAILED':
    case 'DEAD_LETTER':
    case 'PERMANENT_FAILURE':
    case 'OPEN':
    case 'CRITICAL':
      return {
        label: String(status).replace('_', ' '),
        variant: 'rose',
        dot: 'bg-rose-400',
      };
    case 'PENDING':
    case 'RETRYING':
    case 'IN_PROGRESS':
    case 'RETRYABLE_FAILURE':
    case 'HALF_OPEN':
    case 'CIRCUIT_OPEN':
    case 'MEDIUM':
    case 'HIGH':
      return {
        label: String(status).replace('_', ' '),
        variant: 'amber',
        dot: 'bg-amber-400',
      };
    case 'DISABLED':
    case 'LOW':
    default:
      return {
        label: String(status || 'UNKNOWN').replace('_', ' '),
        variant: 'slate',
        dot: 'bg-slate-400',
      };
  }
}

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const res = err?.response?.data;
  if (res?.errors?.length) {
    return res.errors.map((e) => `${e.field ? `${e.field}: ` : ''}${e.message}`).join(', ');
  }
  return res?.message || err?.message || fallback;
}

