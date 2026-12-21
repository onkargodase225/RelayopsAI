import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Send } from 'lucide-react';
import { deliveryService } from '../services/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { Card, Skeleton, EmptyState, ErrorState } from '../components/common/Card.jsx';
import { StatusBadge, Badge } from '../components/common/Badge.jsx';
import { Button } from '../components/common/Button.jsx';
import { ConfirmDialog } from '../components/common/Modal.jsx';
import { formatDateTime, formatLatency, extractErrorMessage } from '../utils/format.js';

export function DeliveriesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') || '';
  const [trigger, setTrigger] = useState('');
  const [cursorStack, setCursorStack] = useState([]);
  const [replayTarget, setReplayTarget] = useState(null);
  const currentCursor = cursorStack[cursorStack.length - 1] || undefined;

  const { hasRole } = useAuth();
  const canReplay = hasRole('DEVELOPER');
  const toast = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['deliveries', { status, trigger, cursor: currentCursor }],
    queryFn: () =>
      deliveryService.list({
        status: status || undefined,
        trigger: trigger || undefined,
        cursor: currentCursor,
        limit: 20,
      }),
  });

  const replayMutation = useMutation({
    mutationFn: (id) => deliveryService.replay(id),
    onSuccess: () => {
      setReplayTarget(null);
      queryClient.invalidateQueries({ queryKey: ['deliveries'] });
      toast.success('Replay queued', 'New delivery job created.');
    },
    onError: (err) => toast.error('Replay failed', extractErrorMessage(err)),
  });

  const items = query.data?.data || [];
  const meta = query.data?.meta || {};

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
          Worker Operations
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Deliveries</h1>
        <p className="mt-1 text-sm text-slate-400">
          Track queued deliveries, retries, dead-letter items, and manual replay executions.
        </p>
      </div>

      <Card className="flex flex-wrap gap-3 p-4">
        <select
          value={status}
          onChange={(e) => {
            const val = e.target.value;
            setSearchParams(val ? { status: val } : {});
            setCursorStack([]);
          }}
          className="rounded-lg border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="DELIVERED">Delivered</option>
          <option value="RETRYING">Retrying</option>
          <option value="PENDING">Pending</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="FAILED">Failed</option>
          <option value="DEAD_LETTER">Dead Letter</option>
        </select>
        <select
          value={trigger}
          onChange={(e) => {
            setTrigger(e.target.value);
            setCursorStack([]);
          }}
          className="rounded-lg border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
        >
          <option value="">All triggers</option>
          <option value="WEBHOOK">Webhook</option>
          <option value="REPLAY">Replay</option>
          <option value="TEST_PING">Test Ping</option>
        </select>
      </Card>

      {query.isError && <ErrorState message={extractErrorMessage(query.error)} onRetry={() => query.refetch()} />}

      {query.isLoading ? (
        <Card className="space-y-3 p-5">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11" />)}
        </Card>
      ) : !items.length ? (
        <EmptyState icon={Send} title="No deliveries found" description="No deliveries match your selected filters." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-surface-700 bg-surface-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Event ID</th>
                  <th className="px-4 py-3 font-medium">Trigger</th>
                  <th className="px-4 py-3 font-medium">Integration</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Attempts</th>
                  <th className="px-4 py-3 font-medium">HTTP</th>
                  <th className="px-4 py-3 font-medium">Latency</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-800">
                {items.map((d) => (
                  <tr key={d.id} className="transition-colors hover:bg-surface-850/70">
                    <td className="px-5 py-3.5">
                      <Link to={`/events/${d.eventRefId}`} className="font-mono text-xs font-semibold text-brand-300 hover:text-brand-200">
                        {d.eventId}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={d.trigger === 'REPLAY' ? 'sky' : 'slate'}>{d.trigger}</Badge>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-300">{d.integration?.name || '—'}</td>
                    <td className="px-4 py-3.5"><StatusBadge status={d.status} /></td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-300">{d.attemptCount}/{d.maxAttempts}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-300">{d.lastHttpStatus ?? '—'}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-400">{formatLatency(d.lastLatencyMs)}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">{formatDateTime(d.createdAt)}</td>
                    <td className="px-4 py-3.5 text-right">
                      {canReplay && ['FAILED', 'DEAD_LETTER', 'DELIVERED'].includes(d.status) && (
                        <Button size="sm" variant="secondary" onClick={() => setReplayTarget(d)}>
                          <RotateCcw className="h-3.5 w-3.5" /> Replay
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-surface-700 px-5 py-3 text-xs text-slate-400">
            <span>{items.length} delivery record(s)</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" disabled={!cursorStack.length} onClick={() => setCursorStack((s) => s.slice(0, -1))}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={!meta.hasMore} onClick={() => setCursorStack((s) => [...s, meta.nextCursor])}>
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(replayTarget)}
        onClose={() => setReplayTarget(null)}
        onConfirm={() => replayMutation.mutate(replayTarget.id)}
        title="Replay Delivery?"
        message={`Create a fresh replay delivery for "${replayTarget?.eventId}"? Original failure attempts stay intact.`}
        confirmLabel="Queue Replay"
        variant="primary"
        loading={replayMutation.isPending}
      />
    </div>
  );
}

