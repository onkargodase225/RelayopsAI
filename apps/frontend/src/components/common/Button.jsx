import { cn } from '../../utils/format.js';

const VARIANTS = {
  primary: 'bg-brand-600 text-white hover:bg-brand-500 border border-brand-500/40 shadow-sm shadow-brand-900/40',
  secondary: 'bg-surface-800 text-slate-200 hover:bg-surface-700 border border-surface-600',
  ghost: 'bg-transparent text-slate-300 hover:bg-surface-800 hover:text-white border border-transparent',
  danger: 'bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/40',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'px-4 py-2 text-sm rounded-lg gap-2',
  lg: 'px-5 py-2.5 text-sm rounded-xl gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  loading = false,
  disabled,
  children,
  ...props
}) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-950 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && (
        <span className="h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
      )}
      {children}
    </button>
  );
}

