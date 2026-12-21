import { NavLink } from 'react-router-dom';
import {
  Activity,
  LayoutDashboard,
  Webhook,
  ListTree,
  Send,
  Sparkles,
  ScrollText,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  X,
} from 'lucide-react';
import { cn } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/integrations', label: 'Integrations', icon: Webhook },
  { to: '/events', label: 'Events', icon: ListTree },
  { to: '/deliveries', label: 'Deliveries', icon: Send },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
  { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { user, organization, role, logout } = useAuth();

  const initials = (user?.name || user?.email || 'RO')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navContent = (
    <div className="flex h-full flex-col bg-surface-900 border-r border-surface-700">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-surface-700 px-4">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-lg shadow-brand-900/50">
            <Activity className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-base font-bold tracking-tight text-white">RelayOps AI</div>
              <div className="truncate text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                Reliability Cloud
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-surface-800 hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        {!collapsed && (
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Platform
          </div>
        )}
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onCloseMobile}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-600/20 text-brand-300 ring-1 ring-inset ring-brand-500/30'
                  : 'text-slate-400 hover:bg-surface-800 hover:text-slate-100',
                collapsed && 'justify-center px-2',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Collapse button (desktop) */}
      <div className="hidden border-t border-surface-700 px-3 py-2 lg:block">
        <button
          onClick={onToggleCollapse}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-400 hover:bg-surface-800 hover:text-slate-100',
            collapsed && 'justify-center px-0',
          )}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>

      {/* User / Org footer */}
      <div className="border-t border-surface-700 p-3">
        <div className={cn('flex items-center gap-3 rounded-xl bg-surface-850 p-2', collapsed && 'justify-center')}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600/25 text-xs font-bold text-brand-300">
            {initials}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-100">{organization?.name || 'Workspace'}</p>
              <p className="truncate text-[11px] text-slate-400">
                {user?.name} · {role}
              </p>
            </div>
          )}
          {!collapsed && (
            <button
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-surface-700 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 transition-all duration-200 lg:sticky lg:top-0 lg:block lg:h-screen',
          collapsed ? 'w-[72px]' : 'w-60',
        )}
      >
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-50 w-64 max-w-[80vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
}

