import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, ListTree, ChevronRight } from 'lucide-react';
import { eventService, integrationService } from '../services/index.js';
import { Card, Skeleton, EmptyState, ErrorState } from '../components/common/Card.jsx';
import { StatusBadge } from '../components/common/Badge.jsx';
import { Button } from '../components/common/Button.jsx';
import { formatDateTime, formatLatency, extractErrorMessage } from '../utils/format.js';

export function EventsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [integrationId, setIntegrationId] = useState('');
  const [cursorStack, setCursorStack] = useState([]);
  const currentCursor = cursorStack[cursorStack.length - 1] || undefined;

  const integrationsQuery = useQuery({
    queryKey: ['integrations'],
    queryFn: () => integrationService.list(),
  });

  const eventsQuery = useQuery({
    queryKey: ['events', { search, status, integrationId, cursor: currentCursor }],
    queryFn: () =>
      eventService.list({
        search: search || undefined,
        status: status || undefined,
        integrationId: integrationId || undefined,
        cursor: currentCursor,
        limit: 20,
      }),
  });

  const items = eventsQuery.data?.data || [];
  const meta = eventsQuery.data?.meta || {};

  const resetPagination = () => setCursorStack([]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
          Event Explorer
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Events</h1>
        <p className="mt-1 text-sm text-slate-400">
          Search incoming webhooks, inspect payloads, review delivery attempts, and replay failures.
        </p>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="search"
              placeholder="Search by event ID or type…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPagination();
              }}
              className="w-full rounded-lg border border-surface-700 bg-surface-950 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <select
            value={integrationId}
            onChange={(e) => {
              setIntegrationId(e.target.value);
              resetPagination();
            }}
            aria-label="Filter by integration"
            className="rounded-lg border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
          >
            <option value="">All integrations</option>
            {(integrationsQuery.data || []).map((intg) => (
              <option key={intg.id} value={intg.id}>
                {intg.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              resetPagination();
            }}
            aria-label="Filter by status"
            className="rounded-lg border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="DELIVERED">Delivered</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="DEAD_LETTER">Dead Letter</option>
          </select>
        </div>
      </Card>

      {eventsQuery.isError && (
        <ErrorState message={extractErrorMessage(eventsQuery.error)} onRetry={() => eventsQuery.refetch()} />
      )}

      {eventsQuery.isLoading ? (
        <Card className="space-y-3 p-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </Card>
      ) : !items.length ? (
        <EmptyState
          icon={ListTree}
          title="No matching events"
          description="Send a webhook to one of your integrations or adjust your active filters."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-surface-700 bg-surface-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Event ID</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Integration</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">HTTP</th>
                  <th className="px-4 py-3 font-medium">Attempts</th>
                  <th className="px-4 py-3 font-medium">Latency</th>
                  <th className="px-4 py-3 font-medium">Received</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-800">
                {items.map((ev) => (
                  <tr key={ev.id} className="transition-colors hover:bg-surface-850/70">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/events/${ev.id}`}
                        className="font-mono text-xs font-semibold text-brand-300 hover:text-brand-200"
                      >
                        {ev.eventId}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-300">{ev.eventType}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-300">{ev.integration?.name || '—'}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                      {ev.lastHttpStatus ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-300 tabular-nums">{ev.attemptCount}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-400">
                      {formatLatency(ev.lastLatencyMs)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">
                      {formatDateTime(ev.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link to={`/events/${ev.id}`} className="text-slate-500 hover:text-white">
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-surface-700 px-5 py-3 text-xs text-slate-400">
            <span>Showing {items.length} event(s) (cursor pagination)</span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={cursorStack.length === 0}
                onClick={() => setCursorStack((s) => s.slice(0, -1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!meta.hasMore}
                onClick={() => setCursorStack((s) => [...s, meta.nextCursor])}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

