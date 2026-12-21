import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, RotateCcw, Sparkles, Clock } from 'lucide-react';
import { aiService, deliveryService, eventService } from '../services/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { Card, CardHeader, Skeleton, ErrorState } from '../components/common/Card.jsx';
import { StatusBadge, Badge } from '../components/common/Badge.jsx';
import { Button } from '../components/common/Button.jsx';
import { JsonViewer } from '../components/common/JsonViewer.jsx';
import { ConfirmDialog } from '../components/common/Modal.jsx';
import { AttemptTimeline } from '../components/events/AttemptTimeline.jsx';
import { extractErrorMessage, formatDateTime, formatLatency } from '../utils/format.js';

export function EventDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const toast = useToast();
  const canReplay = hasRole('DEVELOPER');

  const [replayTarget, setReplayTarget] = useState(null);
  const [aiResult, setAiResult] = useState(null);

  const eventQuery = useQuery({
    queryKey: ['event', id],
    queryFn: () => eventService.getById(id),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status === 'PENDING' ? 3000 : false;
    },
  });

  const replayMutation = useMutation({
    mutationFn: (deliveryId) => deliveryService.replay(deliveryId),
    onSuccess: () => {
      setReplayTarget(null);
      queryClient.invalidateQueries({ queryKey: ['event', id] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['deliveries'] });
      toast.success('Replay queued', 'A new delivery record was created; original history is preserved.');
    },
    onError: (err) => toast.error('Replay failed', extractErrorMessage(err)),
  });

  const aiMutation = useMutation({
    mutationFn: (deliveryId) => aiService.analyzeDelivery(deliveryId),
    onSuccess: (data) => {
      setAiResult(data);
      queryClient.invalidateQueries({ queryKey: ['event', id] });
      toast.success('AI analysis ready', `Severity: ${data.severity}`);
    },
    onError: (err) => toast.error('Analysis failed', extractErrorMessage(err)),
  });

  if (eventQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-44" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (eventQuery.isError) {
    return <ErrorState message={extractErrorMessage(eventQuery.error)} onRetry={() => eventQuery.refetch()} />;
  }

  const event = eventQuery.data;
  const latestDelivery = event.deliveries?.[0];
  const displayAnalysis = aiResult || latestDelivery?.aiAnalysis;
  const canReplayLatest =
    canReplay &&
    latestDelivery &&
    ['FAILED', 'DEAD_LETTER', 'DELIVERED'].includes(latestDelivery.status);

  return (
    <div className="space-y-6">
      <Link
        to="/events"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to events
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-bold text-white sm:text-2xl">{event.eventId}</h1>
            <StatusBadge status={event.status} />
            <Badge variant="violet">{event.eventType}</Badge>
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>Integration: <strong className="text-slate-200">{event.integration?.name}</strong></span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" /> Received {formatDateTime(event.receivedAt)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {latestDelivery && (
            <Button
              variant="secondary"
              loading={aiMutation.isPending}
              onClick={() => aiMutation.mutate(latestDelivery.id)}
            >
              <Sparkles className="h-4 w-4 text-brand-400" /> Analyze with AI
            </Button>
          )}
          {canReplayLatest && (
            <Button onClick={() => setReplayTarget(latestDelivery)}>
              <RotateCcw className="h-4 w-4" /> Replay Event
            </Button>
          )}
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ['Last HTTP Status', event.lastHttpStatus ? `HTTP ${event.lastHttpStatus}` : '—'],
          ['Latency', formatLatency(event.lastLatencyMs)],
          ['Attempts', event.attemptCount],
          ['Delivery Runs', event.deliveries?.length || 0],
        ].map(([label, val]) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="mt-1 font-mono text-lg font-bold text-white">{val}</p>
          </Card>
        ))}
      </div>

      {/* AI Analysis card */}
      {displayAnalysis && (
        <Card className="border-brand-500/30 bg-gradient-to-br from-surface-900 to-brand-950/20">
          <CardHeader
            title="AI Root-Cause Analysis"
            description={`Provider: ${displayAnalysis.provider || 'relayops-ai'} · Read-only advisory (never modifies integrations or auto-replays)`}
            action={<StatusBadge status={displayAnalysis.severity} />}
          />
          <div className="space-y-4 p-5 text-sm">
            <p className="text-slate-200">{displayAnalysis.summary}</p>
            {displayAnalysis.note && (
              <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {displayAnalysis.note}
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-surface-700 bg-surface-950/60 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Possible Causes
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-300">
                  {displayAnalysis.possibleCauses?.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-surface-700 bg-surface-950/60 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Suggested Actions
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-emerald-200/90">
                  {displayAnalysis.suggestedActions?.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Original payload */}
      <JsonViewer title="Original Incoming Payload" data={event.payload} />

      {/* Deliveries & attempt history */}
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-white">Delivery Operations & Attempts</h2>
        {(event.deliveries || []).map((delivery) => (
          <Card key={delivery.id}>
            <CardHeader
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant={delivery.trigger === 'REPLAY' ? 'sky' : 'slate'}>
                    {delivery.trigger}
                  </Badge>
                  <StatusBadge status={delivery.status} />
                  <span className="font-mono text-xs text-slate-400">
                    {delivery.attemptCount}/{delivery.maxAttempts} attempts
                  </span>
                </span>
              }
              description={`Created ${formatDateTime(delivery.createdAt)}${delivery.replayedFromDeliveryId ? ' · Replay preserves original failure record' : ''}`}
              action={
                canReplay &&
                ['FAILED', 'DEAD_LETTER', 'DELIVERED'].includes(delivery.status) ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setReplayTarget(delivery)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Replay
                  </Button>
                ) : null
              }
            />
            <div className="p-5">
              <AttemptTimeline attempts={delivery.attempts} />
            </div>
          </Card>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(replayTarget)}
        onClose={() => setReplayTarget(null)}
        onConfirm={() => replayMutation.mutate(replayTarget.id)}
        title="Replay Event?"
        message={`This creates a new delivery job for "${event.eventId}" and sends it to ${event.integration?.name}. The original delivery attempt history will remain unchanged.`}
        confirmLabel="Queue Replay"
        variant="primary"
        loading={replayMutation.isPending}
      />
    </div>
  );
}

