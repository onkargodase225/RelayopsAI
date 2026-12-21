import { cn } from '../../utils/format.js';

const ACCENT_MAP = {
  violet: 'bg-brand-500/15 text-brand-300 border-brand-500/20',
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
  rose: 'bg-rose-500/15 text-rose-300 border-rose-500/20',
  sky: 'bg-sky-500/15 text-sky-300 border-sky-500/20',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
};

export function MetricCard({ label, value, subtitle, icon: Icon, accent = 'violet' }) {
  return (
    <div className="rounded-xl border border-surface-700 bg-surface-900 p-5 transition-colors hover:border-surface-600">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-white tabular-nums">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', ACCENT_MAP[accent])}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

