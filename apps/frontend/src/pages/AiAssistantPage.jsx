import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles, Send } from 'lucide-react';
import { aiService, integrationService } from '../services/index.js';
import { Card, CardHeader } from '../components/common/Card.jsx';
import { StatusBadge } from '../components/common/Badge.jsx';
import { Button } from '../components/common/Button.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { extractErrorMessage } from '../utils/format.js';

const SUGGESTIONS = [
  'Why is my Inventory Service integration failing?',
  'Are any integrations hitting HTTP 500 or rate limits?',
  'What should I fix before replaying dead-letter events?',
];

export function AiAssistantPage() {
  const toast = useToast();
  const [question, setQuestion] = useState('');
  const [integrationId, setIntegrationId] = useState('');
  const [history, setHistory] = useState([]);

  const integrationsQuery = useQuery({
    queryKey: ['integrations'],
    queryFn: () => integrationService.list(),
  });

  const askMutation = useMutation({
    mutationFn: (payload) => aiService.ask(payload),
    onSuccess: (data, variables) => {
      setHistory((prev) => [
        { id: Date.now(), question: variables.question, result: data },
        ...prev,
      ]);
      setQuestion('');
    },
    onError: (err) => toast.error('Assistant error', extractErrorMessage(err)),
  });

  const handleAsk = (q) => {
    const trimmed = q.trim();
    if (trimmed.length < 3) return;
    askMutation.mutate({
      question: trimmed,
      integrationId: integrationId || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
          Gemini Diagnostics
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">AI Debugging Assistant</h1>
        <p className="mt-1 text-sm text-slate-400">
          Ask questions grounded in redacted recent delivery failures. AI provides read-only suggestions and never modifies destinations.
        </p>
      </div>

      <Card>
        <CardHeader title="Ask RelayOps AI" description="Optional integration scoping focuses context on a single endpoint." />
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleAsk(s)}
                disabled={askMutation.isPending}
                className="rounded-full border border-surface-600 bg-surface-850 px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-brand-500/40 hover:text-white"
              >
                {s}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(question);
            }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <select
              value={integrationId}
              onChange={(e) => setIntegrationId(e.target.value)}
              className="rounded-lg border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none sm:w-52"
            >
              <option value="">All integrations</option>
              {(integrationsQuery.data || []).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask why an integration is failing…"
              className="flex-1 rounded-lg border border-surface-700 bg-surface-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
            />
            <Button type="submit" loading={askMutation.isPending} disabled={question.trim().length < 3}>
              <Send className="h-4 w-4" /> Analyze
            </Button>
          </form>
        </div>
      </Card>

      <div className="space-y-4">
        {history.map((item) => (
          <Card key={item.id} className="border-brand-500/25">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand-400" />
                  <span>{item.question}</span>
                </span>
              }
              description={`Provider: ${item.result.provider} · Failures inspected: ${item.result.failuresAnalyzed}`}
              action={<StatusBadge status={item.result.severity} />}
            />
            <div className="space-y-4 p-5">
              <p className="text-sm text-slate-200">{item.result.summary}</p>
              {item.result.note && (
                <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {item.result.note}
                </p>
              )}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-surface-700 bg-surface-950/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Possible Causes</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-300">
                    {item.result.possibleCauses?.map((c, idx) => <li key={idx}>{c}</li>)}
                  </ul>
                </div>
                <div className="rounded-xl border border-surface-700 bg-surface-950/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Suggested Actions</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-emerald-200/90">
                    {item.result.suggestedActions?.map((a, idx) => <li key={idx}>{a}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

