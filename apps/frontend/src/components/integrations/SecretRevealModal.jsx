import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { Modal } from '../common/Modal.jsx';
import { Button } from '../common/Button.jsx';

export function SecretRevealModal({ open, onClose, integrationName, secret, ingestUrl }) {
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const copy = async (value, setter) => {
    try {
      await navigator.clipboard.writeText(value);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save Your Signing Secret"
      description={`Shown once for "${integrationName}". Store it securely — RelayOps encrypts it at rest and never displays it again.`}
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          Use this HMAC-SHA256 secret to sign incoming requests with the{' '}
          <code className="font-mono font-semibold text-amber-100">X-RelayOps-Signature</code> header.
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-400">Signing Secret</label>
          <div className="flex items-center gap-2 rounded-lg border border-surface-700 bg-surface-950 p-2.5">
            <KeyRound className="h-4 w-4 shrink-0 text-brand-400" />
            <code className="flex-1 truncate font-mono text-xs text-emerald-300">{secret}</code>
            <Button size="sm" variant="secondary" onClick={() => copy(secret, setCopiedSecret)}>
              {copiedSecret ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSecret ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>

        {ingestUrl && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-400">Webhook Ingestion Endpoint</label>
            <div className="flex items-center gap-2 rounded-lg border border-surface-700 bg-surface-950 p-2.5">
              <code className="flex-1 truncate font-mono text-xs text-sky-300">{ingestUrl}</code>
              <Button size="sm" variant="secondary" onClick={() => copy(ingestUrl, setCopiedUrl)}>
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedUrl ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <Button onClick={onClose}>I&apos;ve Saved This Secret</Button>
        </div>
      </div>
    </Modal>
  );
}

