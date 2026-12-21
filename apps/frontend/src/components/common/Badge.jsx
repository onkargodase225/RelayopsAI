import { cn, getStatusMeta } from '../../utils/format.js';

const VARIANT_CLASSES = {
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  rose: 'bg-rose-500/15 text-rose-300 border-rose-500/25',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
  violet: 'bg-brand-500/15 text-brand-300 border-brand-500/25',
  sky: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
  slate: 'bg-slate-500/15 text-slate-300 border-slate-500/25',
};

export function Badge({ children, variant = 'slate', dot, className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.slate,
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, className }) {
  const meta = getStatusMeta(status);
  return (
    <Badge variant={meta.variant} dot={meta.dot} className={className}>
      {meta.label}
    </Badge>
  );
}

