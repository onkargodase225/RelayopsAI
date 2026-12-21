import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { auditService } from '../services/index.js';
import { Card, Skeleton, EmptyState, ErrorState } from '../components/common/Card.jsx';
import { Badge } from '../components/common/Badge.jsx';
import { Button } from '../components/common/Button.jsx';
import { formatDateTime, extractErrorMessage } from '../utils/format.js';

export function AuditLogsPage() {
  const [action, setAction] = useState('');
  const [cursorStack, setCursorStack] = useState([]);
  const currentCursor = cursorStack[cursorStack.length - 1] || undefined;

  const query = useQuery({
    queryKey: ['audit-logs', { action, cursor: currentCursor }],
    queryFn: () =>
      auditService.list({
        action: action || undefined,
        cursor: currentCursor,
        limit: 25,
      }),
  });

  const items = query.data?.data || [];
  const meta = query.data?.meta || {};

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
          Security & Compliance
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Audit Logs</h1>
        <p className="mt-1 text-sm text-slate-400">
          Immutable organization activity log covering integrations, replays, team changes, and AI requests.
        </p>
      </div>

      <Card className="p-4">
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setCursorStack([]);
          }}
          className="rounded-lg border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
        >
          <option value="">All actions</option>
          <option value="INTEGRATION_CREATED">Integration created</option>
          <option value="INTEGRATION_UPDATED">Integration updated</option>
          <option value="INTEGRATION_DISABLED">Integration disabled</option>
          <option value="INTEGRATION_SECRET_ROTATED">Secret rotated</option>
          <option value="EVENT_REPLAYED">Event replayed</option>
          <option value="MEMBER_INVITED">Member invited</option>
          <option value="MEMBER_ROLE_CHANGED">Role changed</option>
          <option value="ORG_SETTINGS_UPDATED">Settings updated</option>
          <option value="AI_ANALYSIS_REQUESTED">AI analysis requested</option>
        </select>
      </Card>

      {query.isError && <ErrorState message={extractErrorMessage(query.error)} onRetry={() => query.refetch()} />}

      {query.isLoading ? (
        <Card className="space-y-3 p-5">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11" />)}
        </Card>
      ) : !items.length ? (
        <EmptyState icon={ScrollText} title="No audit events yet" description="Actions taken inside this organization will appear here." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-surface-700 bg-surface-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Summary</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-800">
                {items.map((log) => (
                  <tr key={log._id} className="hover:bg-surface-850/60">
                    <td className="px-5 py-3.5"><Badge variant="violet">{log.action}</Badge></td>
                    <td className="px-4 py-3.5 text-xs text-slate-200">{log.summary}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-400">
                      {log.actorEmail} <span className="text-slate-600">({log.actorRole})</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-surface-700 px-5 py-3 text-xs text-slate-400">
            <span>{items.length} log entries</span>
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
    </div>
  );
}

