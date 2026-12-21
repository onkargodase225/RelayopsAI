import { StatusBadge } from '../common/Badge.jsx';
import { JsonViewer } from '../common/JsonViewer.jsx';
import { formatDateTime, formatLatency } from '../../utils/format.js';

export function AttemptTimeline({ attempts = [] }) {
  if (!attempts.length) {
    return (
      <div className="rounded-xl border border-dashed border-surface-700 bg-surface-950/50 p-6 text-center text-xs text-slate-500">
        No delivery attempts recorded yet. Waiting for worker pickup.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {attempts.map((attempt) => (
        <div
          key={attempt.id}
          className="rounded-xl border border-surface-700 bg-surface-950/60 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-800 font-mono text-xs font-semibold text-slate-200">
                {attempt.attemptNumber}
              </span>
              <StatusBadge status={attempt.outcome} />
              {attempt.httpStatus !== null && (
                <span className="font-mono text-xs font-semibold text-slate-300">
                  HTTP {attempt.httpStatus}
                </span>
              )}
              <span className="font-mono text-xs text-slate-500">
                {formatLatency(attempt.latencyMs)}
              </span>
            </div>
            <span className="text-[11px] text-slate-500">{formatDateTime(attempt.completedAt)}</span>
          </div>

          {attempt.errorMessage && (
            <p className="mt-2 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-1.5 font-mono text-xs text-rose-300">
              {attempt.errorMessage}
            </p>
          )}

          {attempt.retryDelayMs && (
            <p className="mt-2 text-[11px] text-amber-300">
              Next retry scheduled in {Math.round(attempt.retryDelayMs / 1000)}s (exponential backoff + jitter)
            </p>
          )}

          {attempt.responseBody && (
            <div className="mt-3">
              <JsonViewer title="Destination Response" data={attempt.responseBody} maxHeight="max-h-40" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

