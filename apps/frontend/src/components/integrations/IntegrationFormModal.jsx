import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from '../common/Modal.jsx';
import { Input, Select } from '../common/Input.jsx';
import { Button } from '../common/Button.jsx';

const DEFAULT_FORM = {
  name: '',
  description: '',
  type: 'INVENTORY',
  destinationUrl: '',
  method: 'POST',
  maxAttempts: 5,
  initialDelayMs: 2000,
  timeoutMs: 10000,
  customHeaders: [],
};

export function IntegrationFormModal({ open, onClose, onSubmit, initialData = null, loading = false }) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      if (initialData) {
        setForm({
          name: initialData.name || '',
          description: initialData.description || '',
          type: initialData.type || 'REST_API',
          destinationUrl: initialData.destinationUrl || '',
          method: initialData.method || 'POST',
          maxAttempts: initialData.retryConfig?.maxAttempts || 5,
          initialDelayMs: initialData.retryConfig?.initialDelayMs || 2000,
          timeoutMs: initialData.retryConfig?.timeoutMs || 10000,
          customHeaders: [],
        });
      } else {
        setForm(DEFAULT_FORM);
      }
      setError('');
    }
  }, [open, initialData]);

  const handleHeaderAdd = () => {
    setForm((prev) => ({
      ...prev,
      customHeaders: [...prev.customHeaders, { key: '', value: '', isSecret: false }],
    }));
  };

  const handleHeaderChange = (index, field, value) => {
    setForm((prev) => ({
      ...prev,
      customHeaders: prev.customHeaders.map((h, i) => (i === index ? { ...h, [field]: value } : h)),
    }));
  };

  const handleHeaderRemove = (index) => {
    setForm((prev) => ({
      ...prev,
      customHeaders: prev.customHeaders.filter((_, i) => i !== index),
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('Integration name is required.');
      return;
    }
    try {
      new URL(form.destinationUrl);
    } catch {
      setError('Please enter a valid http:// or https:// destination URL.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      type: form.type,
      destinationUrl: form.destinationUrl.trim(),
      method: form.method,
      retryConfig: {
        maxAttempts: Number(form.maxAttempts),
        initialDelayMs: Number(form.initialDelayMs),
        maxDelayMs: 60000,
        timeoutMs: Number(form.timeoutMs),
      },
    };

    const validHeaders = form.customHeaders.filter((h) => h.key.trim() && h.value.trim());
    if (validHeaders.length || !initialData) {
      payload.customHeaders = validHeaders;
    }

    onSubmit(payload);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialData ? 'Edit Integration' : 'Create Integration'}
      description="Configure destination webhook endpoint, retry policy, and custom headers."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="intg-name"
            label="Integration Name"
            placeholder="Inventory Service"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <Select
            id="intg-type"
            label="Type"
            value={form.type}
            onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
          >
            <option value="INVENTORY">Inventory Service</option>
            <option value="STRIPE">Payment (Stripe-like)</option>
            <option value="SHOPIFY">E-commerce (Shopify-like)</option>
            <option value="CRM">Customer CRM</option>
            <option value="REST_API">Custom REST API</option>
          </Select>
        </div>

        <Input
          id="intg-desc"
          label="Description"
          placeholder="Updates warehouse stock on incoming order events"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        />

        <div className="grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-3">
            <Input
              id="intg-url"
              label="Destination URL"
              type="url"
              placeholder="https://api.example.com/webhooks/orders"
              value={form.destinationUrl}
              onChange={(e) => setForm((f) => ({ ...f, destinationUrl: e.target.value }))}
              required
            />
          </div>
          <Select
            id="intg-method"
            label="Method"
            value={form.method}
            onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
          >
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="PATCH">PATCH</option>
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            id="intg-attempts"
            label="Max Attempts"
            type="number"
            min={1}
            max={10}
            value={form.maxAttempts}
            onChange={(e) => setForm((f) => ({ ...f, maxAttempts: e.target.value }))}
          />
          <Input
            id="intg-delay"
            label="Initial Delay (ms)"
            type="number"
            min={500}
            max={60000}
            step={500}
            value={form.initialDelayMs}
            onChange={(e) => setForm((f) => ({ ...f, initialDelayMs: e.target.value }))}
          />
          <Input
            id="intg-timeout"
            label="Timeout (ms)"
            type="number"
            min={1000}
            max={30000}
            step={1000}
            value={form.timeoutMs}
            onChange={(e) => setForm((f) => ({ ...f, timeoutMs: e.target.value }))}
          />
        </div>

        <div className="space-y-2 rounded-xl border border-surface-700 bg-surface-950/60 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Custom Headers {initialData && <span className="text-slate-500">(leave empty to keep existing)</span>}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={handleHeaderAdd}>
              <Plus className="h-3.5 w-3.5" /> Add Header
            </Button>
          </div>
          {form.customHeaders.map((h, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                placeholder="Header-Name"
                value={h.key}
                onChange={(e) => handleHeaderChange(idx, 'key', e.target.value)}
                className="w-1/3 rounded-lg border border-surface-700 bg-surface-900 px-2.5 py-1.5 text-xs text-slate-100"
              />
              <input
                placeholder="Value"
                type={h.isSecret ? 'password' : 'text'}
                value={h.value}
                onChange={(e) => handleHeaderChange(idx, 'value', e.target.value)}
                className="flex-1 rounded-lg border border-surface-700 bg-surface-900 px-2.5 py-1.5 text-xs text-slate-100"
              />
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  checked={h.isSecret}
                  onChange={(e) => handleHeaderChange(idx, 'isSecret', e.target.checked)}
                />
                Secret
              </label>
              <button
                type="button"
                onClick={() => handleHeaderRemove(idx)}
                className="rounded p-1 text-slate-400 hover:bg-surface-800 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            {initialData ? 'Save Changes' : 'Create Integration'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

