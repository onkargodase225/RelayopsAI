import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Copy,
  Check,
  KeyRound,
  Send,
  Trash2,
  Edit3,
  RotateCcw,
} from 'lucide-react';
import { integrationService } from '../services/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { Button } from '../components/common/Button.jsx';
import { Card, CardHeader, Skeleton, ErrorState } from '../components/common/Card.jsx';
import { StatusBadge, Badge } from '../components/common/Badge.jsx';
import { ConfirmDialog } from '../components/common/Modal.jsx';
import { IntegrationFormModal } from '../components/integrations/IntegrationFormModal.jsx';
import { SecretRevealModal } from '../components/integrations/SecretRevealModal.jsx';
import { extractErrorMessage, formatLatency } from '../utils/format.js';

export function IntegrationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('DEVELOPER');
  const canAdmin = hasRole('ADMIN');

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [rotateConfirm, setRotateConfirm] = useState(false);
  const [revealSecret, setRevealSecret] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['integration', id],
    queryFn: () => integrationService.getById(id),
  });

  const ingestUrl = `${window.location.origin}/api/v1/webhooks/${id}`;

  const updateMutation = useMutation({
    mutationFn: (payload) => integrationService.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', id] });
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      setEditOpen(false);
      toast.success('Integration updated');
    },
    onError: (err) => toast.error('Update failed', extractErrorMessage(err)),
  });

  const testMutation = useMutation({
    mutationFn: () => integrationService.testPing(id),
    onSuccess: (res) => {
      toast.success('Test ping queued', `Event ${res.eventId} sent to worker.`);
      navigate(`/events/${res.eventRefId}`);
    },
    onError: (err) => toast.error('Test failed', extractErrorMessage(err)),
  });

  const rotateMutation = useMutation({
    mutationFn: () => integrationService.rotateSecret(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['integration', id] });
      setRotateConfirm(false);
      setRevealSecret(res.signingSecret);
    },
    onError: (err) => toast.error('Rotation failed', extractErrorMessage(err)),
  });

  const resetCircuitMutation = useMutation({
    mutationFn: () => integrationService.resetCircuit(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', id] });
      toast.success('Circuit breaker reset', 'State restored to CLOSED.');
    },
    onError: (err) => toast.error('Reset failed', extractErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => integrationService.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      toast.success('Integration deleted');
      navigate('/integrations');
    },
    onError: (err) => toast.error('Delete failed', extractErrorMessage(err)),
  });

  const copyIngest = async () => {
    await navigator.clipboard.writeText(ingestUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (detailQuery.isError) {
    return <ErrorState message={extractErrorMessage(detailQuery.error)} onRetry={() => detailQuery.refetch()} />;
  }

  const intg = detailQuery.data;

  return (
    <div className="space-y-6">
      <Link
        to="/integrations"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to integrations
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">{intg.name}</h1>
            <Badge variant="violet">{intg.type}</Badge>
            <StatusBadge status={intg.status} />
          </div>
          <p className="mt-1 text-sm text-slate-400">{intg.description || 'No description provided.'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <Button
                variant="secondary"
                disabled={intg.status !== 'ACTIVE'}
                loading={testMutation.isPending}
                onClick={() => testMutation.mutate()}
              >
                <Send className="h-4 w-4" /> Test Connectivity
              </Button>
              <Button variant="secondary" onClick={() => setEditOpen(true)}>
                <Edit3 className="h-4 w-4" /> Edit
              </Button>
            </>
          )}
          {canAdmin && (
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          )}
        </div>
      </div>

      {/* Metrics row */}
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ['Total Events', intg.metrics?.totalEvents ?? 0],
          ['Delivered', intg.metrics?.deliveredCount ?? 0],
          ['Success Rate', `${intg.metrics?.successRate ?? 100}%`],
          ['Avg Latency', formatLatency(intg.metrics?.avgLatencyMs)],
        ].map(([label, val]) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="mt-1 text-xl font-bold text-white tabular-nums">{val}</p>
          </Card>
        ))}
      </div>

      {/* Ingestion endpoint */}
      <Card>
        <CardHeader
          title="Webhook Ingestion Endpoint"
          description="Send signed POST requests with X-RelayOps-Signature header to trigger delivery."
        />
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-surface-700 bg-surface-950 p-3">
            <Badge variant="emerald">POST</Badge>
            <code className="flex-1 truncate font-mono text-xs text-sky-300">{ingestUrl}</code>
            <Button size="sm" variant="secondary" onClick={copyIngest}>
              {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedUrl ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface-700 bg-surface-950/60 px-4 py-3 text-xs">
            <div>
              <span className="text-slate-400">Signing secret prefix: </span>
              <code className="font-mono text-slate-200">{intg.signingSecretPrefix}</code>
            </div>
            {canAdmin && (
              <Button size="sm" variant="secondary" onClick={() => setRotateConfirm(true)}>
                <KeyRound className="h-3.5 w-3.5" /> Rotate Secret
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Configuration & Circuit breaker */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Destination & Retry Policy" />
          <dl className="divide-y divide-surface-800 px-5 text-xs">
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-slate-400">Destination URL</dt>
              <dd className="break-all text-right font-mono text-slate-200">{intg.destinationUrl}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-400">HTTP Method</dt>
              <dd className="font-mono text-slate-200">{intg.method}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-400">Max Attempts</dt>
              <dd className="text-slate-200">{intg.retryConfig?.maxAttempts}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-400">Initial Backoff Delay</dt>
              <dd className="text-slate-200">{intg.retryConfig?.initialDelayMs}ms</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-400">Request Timeout</dt>
              <dd className="text-slate-200">{intg.retryConfig?.timeoutMs}ms</dd>
            </div>
          </dl>
        </Card>

        <Card>
          <CardHeader
            title="Circuit Breaker"
            description="Stops sending to repeatedly failing destinations until cooldown completes."
            action={
              canEdit && intg.circuitBreaker?.state !== 'CLOSED' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={resetCircuitMutation.isPending}
                  onClick={() => resetCircuitMutation.mutate()}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Circuit
                </Button>
              ) : null
            }
          />
          <dl className="divide-y divide-surface-800 px-5 text-xs">
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-400">Current State</dt>
              <dd><StatusBadge status={intg.circuitBreaker?.state || 'CLOSED'} /></dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-400">Consecutive Failures</dt>
              <dd className="text-slate-200">{intg.circuitBreaker?.failureCount ?? 0}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-400">Lifetime Successes</dt>
              <dd className="text-slate-200">{intg.circuitBreaker?.successCount ?? 0}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <IntegrationFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initialData={intg}
        onSubmit={(payload) => updateMutation.mutate(payload)}
        loading={updateMutation.isPending}
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Integration?"
        message={`This will permanently remove "${intg.name}". Historical events will remain in logs.`}
        confirmLabel="Delete Integration"
        loading={deleteMutation.isPending}
      />

      <ConfirmDialog
        open={rotateConfirm}
        onClose={() => setRotateConfirm(false)}
        onConfirm={() => rotateMutation.mutate()}
        title="Rotate Signing Secret?"
        message="Existing webhook senders using the old secret will be rejected until updated with the new secret."
        confirmLabel="Rotate Secret"
        variant="primary"
        loading={rotateMutation.isPending}
      />

      <SecretRevealModal
        open={Boolean(revealSecret)}
        onClose={() => setRevealSecret(null)}
        integrationName={intg.name}
        secret={revealSecret}
        ingestUrl={ingestUrl}
      />
    </div>
  );
}

