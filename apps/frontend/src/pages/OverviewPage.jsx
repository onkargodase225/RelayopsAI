import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  RefreshCw,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { analyticsService } from '../services/index.js';
import { MetricCard } from '../components/dashboard/MetricCard.jsx';
import { DeliveryTrendsChart } from '../components/dashboard/DeliveryTrendsChart.jsx';
import { Card, CardHeader, Skeleton, ErrorState } from '../components/common/Card.jsx';
import { StatusBadge } from '../components/common/Badge.jsx';
import { formatLatency, formatNumber, formatRelativeTime, extractErrorMessage, cn } from '../utils/format.js';

export function OverviewPage() {
  const [range, setRange] = useState('24h');

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    queryFn: analyticsService.overview,
    refetchInterval: 30000,
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics', 'trends', range],
    queryFn: () => analyticsService.trends({ range }),
    refetchInterval: 30000,
  });

  const summary = overviewQuery.data?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
            Observability Console
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Workspace overview</h1>
          <p className="mt-1 text-sm text-slate-400">
            Monitor incoming webhook events, background deliveries, retries, and integration health.
          </p>
        </div>
        <button
          onClick={() => {
            overviewQuery.refetch();
            trendsQuery.refetch();
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-surface-600 bg-surface-850 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-surface-800"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', overviewQuery.isFetching && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {overviewQuery.isError && (
        <ErrorState
          message={extractErrorMessage(overviewQuery.error, 'Could not load overview metrics.')}
          onRetry={() => overviewQuery.refetch()}
        />
      )}

      {/* Metrics grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {overviewQuery.isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)
        ) : (
          <>
            <MetricCard
              label="Total Events"
              value={formatNumber(summary?.totalEvents)}
              subtitle={`${formatNumber(summary?.pending)} pending · ${formatNumber(summary?.retryCount)} retries`}
              icon={Activity}
              accent="violet"
            />
            <MetricCard
              label="Success Rate"
              value={`${summary?.successRate ?? 100}%`}
              subtitle={`${formatNumber(summary?.delivered)} delivered`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <MetricCard
              label="Failed Deliveries"
              value={formatNumber(summary?.failed)}
              subtitle={`${formatNumber(summary?.deadLetter)} in dead-letter queue`}
              icon={AlertTriangle}
              accent="rose"
            />
            <MetricCard
              label="Average Latency"
              value={formatLatency(summary?.avgLatencyMs)}
              subtitle={`${summary?.activeIntegrations ?? 0} active integrations`}
              icon={Gauge}
              accent="sky"
            />
          </>
        )}
      </div>

      {/* Trends chart */}
      <Card>
        <CardHeader
          title="Delivery Trends"
          description="Delivered, failed, and pending webhook operations over time."
          action={
            <div className="inline-flex rounded-lg border border-surface-700 bg-surface-950 p-0.5">
              {['24h', '7d', '30d'].map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    range === r ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-100',
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          }
        />
        <div className="p-5">
          {trendsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <DeliveryTrendsChart data={trendsQuery.data || []} />
          )}
        </div>
      </Card>

      {/* Bottom 2-column grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Integration health */}
        <Card>
          <CardHeader
            title="Integration Health"
            description="24-hour delivery reliability and circuit breaker state."
            action={
              <Link to="/integrations" className="inline-flex items-center gap-1 text-xs font-medium text-brand-400 hover:text-brand-300">
                Manage <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-surface-800">
            {overviewQuery.isLoading && (
              <div className="space-y-3 p-5">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            )}
            {!overviewQuery.isLoading && !overviewQuery.data?.integrationHealth?.length && (
              <div className="p-8 text-center text-xs text-slate-500">
                No integrations configured yet. Create your first integration to start receiving webhooks.
              </div>
            )}
            {overviewQuery.data?.integrationHealth?.map((intg) => (
              <Link
                key={intg.id}
                to={`/integrations/${intg.id}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-surface-850"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{intg.name}</span>
                    <StatusBadge status={intg.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {intg.type} · Circuit: {intg.circuitState} · {intg.deliveries24h} deliveries (24h)
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={cn('text-sm font-semibold tabular-nums', intg.successRate >= 95 ? 'text-emerald-400' : intg.successRate >= 80 ? 'text-amber-400' : 'text-rose-400')}>
                    {intg.successRate}%
                  </p>
                  <p className="text-[11px] text-slate-500">{formatLatency(intg.avgLatencyMs)}</p>
                </div>
              </Link>
            ))}
          </div>
        </Card>

        {/* Recent failures */}
        <Card>
          <CardHeader
            title="Recent Failures"
            description="Deliveries requiring investigation or replay."
            action={
              <Link to="/deliveries?status=DEAD_LETTER" className="inline-flex items-center gap-1 text-xs font-medium text-brand-400 hover:text-brand-300">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-surface-800">
            {overviewQuery.isLoading && (
              <div className="space-y-3 p-5">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            )}
            {!overviewQuery.isLoading && !overviewQuery.data?.recentFailures?.length && (
              <div className="p-8 text-center text-xs text-emerald-400/90">
                All clear — no recent delivery failures.
              </div>
            )}
            {overviewQuery.data?.recentFailures?.map((f) => (
              <Link
                key={f.id}
                to={`/events/${f.eventRefId}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-surface-850"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <code className="truncate font-mono text-xs font-semibold text-brand-300">
                      {f.eventId}
                    </code>
                    <StatusBadge status={f.status} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {f.integration?.name || 'Unknown'} · {f.lastError || `HTTP ${f.lastHttpStatus}`}
                  </p>
                </div>
                <div className="shrink-0 text-right text-[11px] text-slate-500">
                  <div className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {formatRelativeTime(f.updatedAt)}
                  </div>
                  <div>{f.attemptCount} attempts</div>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

