import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Webhook, ArrowRight, Send, Power } from 'lucide-react';
import { integrationService } from '../services/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { Button } from '../components/common/Button.jsx';
import { Card, Skeleton, EmptyState, ErrorState } from '../components/common/Card.jsx';
import { StatusBadge, Badge } from '../components/common/Badge.jsx';
import { IntegrationFormModal } from '../components/integrations/IntegrationFormModal.jsx';
import { SecretRevealModal } from '../components/integrations/SecretRevealModal.jsx';
import { extractErrorMessage, formatLatency } from '../utils/format.js';

export function IntegrationsPage() {
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('DEVELOPER');

  const [createOpen, setCreateOpen] = useState(false);
  const [reveal, setReveal] = useState(null);

  const listQuery = useQuery({
    queryKey: ['integrations'],
    queryFn: () => integrationService.list(),
  });

  const createMutation = useMutation({
    mutationFn: integrationService.create,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      setCreateOpen(false);
      setReveal({
        name: data.integration.name,
        secret: data.signingSecret,
        ingestUrl: `${window.location.origin}/api/v1/webhooks/${data.integration.id}`,
      });
      toast.success('Integration created', `"${data.integration.name}" is now active.`);
    },
    onError: (err) => toast.error('Creation failed', extractErrorMessage(err)),
  });

  const testMutation = useMutation({
    mutationFn: integrationService.testPing,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Test ping queued', 'Check Events or Deliveries for live outcome.');
    },
    onError: (err) => toast.error('Test failed', extractErrorMessage(err)),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, status }) => integrationService.update(id, { status }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      toast.info('Status updated', `"${updated.name}" is now ${updated.status}.`);
    },
    onError: (err) => toast.error('Update failed', extractErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
            Integration Hub
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Integrations</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure webhook destinations, signing secrets, retry policies, and circuit breakers.
          </p>
        </div>
        {canEdit && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Integration
          </Button>
        )}
      </div>

      {listQuery.isError && (
        <ErrorState message={extractErrorMessage(listQuery.error)} onRetry={() => listQuery.refetch()} />
      )}

      {listQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-52" />
          ))}
        </div>
      ) : !listQuery.data?.length ? (
        <EmptyState
          icon={Webhook}
          title="No integrations configured"
          description="Add a payment gateway, inventory API, CRM, or custom REST endpoint to start receiving webhooks."
          action={
            canEdit && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Create first integration
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {listQuery.data.map((intg) => (
            <Card key={intg.id} className="flex flex-col justify-between p-5 transition-colors hover:border-surface-600">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/integrations/${intg.id}`}
                      className="block truncate text-base font-semibold text-white hover:text-brand-300"
                    >
                      {intg.name}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge variant="violet">{intg.type}</Badge>
                      <StatusBadge status={intg.status} />
                      {intg.circuitBreaker?.state !== 'CLOSED' && (
                        <StatusBadge status={intg.circuitBreaker?.state} />
                      )}
                    </div>
                  </div>
                </div>

                {intg.description && (
                  <p className="mt-3 line-clamp-2 text-xs text-slate-400">{intg.description}</p>
                )}

                <div className="mt-4 rounded-lg border border-surface-700 bg-surface-950 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {intg.method} Destination
                  </div>
                  <code className="mt-0.5 block truncate font-mono text-xs text-slate-300">
                    {intg.destinationUrl}
                  </code>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-surface-850 px-2 py-2">
                    <div className="text-xs font-semibold text-white tabular-nums">
                      {intg.stats24h?.total ?? 0}
                    </div>
                    <div className="text-[10px] text-slate-500">24h vol</div>
                  </div>
                  <div className="rounded-lg bg-surface-850 px-2 py-2">
                    <div className="text-xs font-semibold text-emerald-400 tabular-nums">
                      {intg.stats24h?.successRate ?? 100}%
                    </div>
                    <div className="text-[10px] text-slate-500">success</div>
                  </div>
                  <div className="rounded-lg bg-surface-850 px-2 py-2">
                    <div className="text-xs font-semibold text-sky-400 tabular-nums">
                      {formatLatency(intg.stats24h?.avgLatencyMs)}
                    </div>
                    <div className="text-[10px] text-slate-500">latency</div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-surface-800 pt-3.5">
                <div className="flex items-center gap-1.5">
                  {canEdit && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={intg.status !== 'ACTIVE' || testMutation.isPending}
                        onClick={() => testMutation.mutate(intg.id)}
                      >
                        <Send className="h-3.5 w-3.5" /> Test
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          toggleMutation.mutate({
                            id: intg.id,
                            status: intg.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                          })
                        }
                        title={intg.status === 'ACTIVE' ? 'Disable integration' : 'Enable integration'}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
                <Link
                  to={`/integrations/${intg.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-400 hover:text-brand-300"
                >
                  Details <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      <IntegrationFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={(payload) => createMutation.mutate(payload)}
        loading={createMutation.isPending}
      />

      <SecretRevealModal
        open={Boolean(reveal)}
        onClose={() => setReveal(null)}
        integrationName={reveal?.name}
        secret={reveal?.secret}
        ingestUrl={reveal?.ingestUrl}
      />
    </div>
  );
}

