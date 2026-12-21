import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ShieldCheck, Zap, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { Input } from '../components/common/Input.jsx';
import { Button } from '../components/common/Button.jsx';
import { extractErrorMessage } from '../utils/format.js';

export function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login({ email: email.trim(), password });
      toast.success('Welcome back', 'Signed in to RelayOps AI.');
      navigate('/');
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-surface-950">
      {/* Left branding panel */}
      <div className="hidden w-1/2 flex-col justify-between border-r border-surface-700 bg-gradient-to-br from-surface-900 via-surface-950 to-brand-950/30 p-12 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-lg shadow-brand-900/50">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-white">RelayOps AI</div>
            <div className="text-[11px] uppercase tracking-widest text-slate-400">
              API Reliability Platform
            </div>
          </div>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white">
            Manage integrations. Process webhooks. Recover failures. Debug with AI.
          </h1>
          <p className="text-sm leading-relaxed text-slate-400">
            Built for engineering teams that need durable webhook delivery, exponential backoff retries,
            circuit breakers, replay workflows, and AI-assisted failure root-cause analysis.
          </p>
          <div className="grid gap-3 pt-2 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <Zap className="h-4 w-4 text-brand-400" />
              <span>Async BullMQ delivery worker with automatic retries & DLQ</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>HMAC-SHA256 signatures, AES-256-GCM secrets & multi-tenant RBAC</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>Gemini-powered failure diagnostics with redacted context</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500">
          RelayOps AI · Production-minded MERN + Redis + BullMQ Observability
        </div>
      </div>

      {/* Right auth form */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 text-white">
              <Activity className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold text-white">RelayOps AI</span>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">Sign in</h2>
            <p className="mt-1 text-sm text-slate-400">
              Access your organization&apos;s integration reliability console.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-surface-700 bg-surface-900 p-6">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
              >
                {error}
              </div>
            )}

            <Input
              id="login-email"
              label="Work Email"
              type="email"
              placeholder="demo@relayops.dev"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Input
              id="login-password"
              label="Password"
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <Button type="submit" loading={loading} className="w-full">
              Sign in
            </Button>

            <p className="text-center text-xs text-slate-400">
              Don&apos;t have a workspace yet?{' '}
              <Link to="/register" className="font-medium text-brand-400 hover:text-brand-300">
                Create organization
              </Link>
            </p>
          </form>

          <div className="rounded-xl border border-surface-700 bg-surface-900/60 px-4 py-3 text-xs text-slate-400">
            <span className="font-semibold text-slate-300">Seeded demo account:</span>{' '}
            <code className="font-mono text-brand-300">demo@relayops.dev</code> /{' '}
            <code className="font-mono text-brand-300">Password123!</code>
          </div>
        </div>
      </div>
    </div>
  );
}

