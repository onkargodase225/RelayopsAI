import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, Radio } from 'lucide-react';
import { Sidebar } from './Sidebar.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { cn } from '../../utils/format.js';

const PAGE_TITLES = {
  '/': 'Overview',
  '/integrations': 'Integrations',
  '/events': 'Events',
  '/deliveries': 'Deliveries',
  '/ai-assistant': 'AI Assistant',
  '/audit-logs': 'Audit Logs',
  '/settings': 'Settings',
};

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { connected } = useSocket();
  const { organization } = useAuth();
  const { pathname } = useLocation();

  const baseRoute = `/${pathname.split('/')[1] || ''}`;
  const title = PAGE_TITLES[baseRoute] || 'Console';

  return (
    <div className="flex min-h-screen bg-surface-950 text-slate-100">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-surface-700 bg-surface-950/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-400 hover:bg-surface-800 hover:text-white lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="hidden text-slate-400 sm:inline">{organization?.name || 'Workspace'}</span>
              <span className="hidden text-slate-600 sm:inline">/</span>
              <span className="font-semibold text-white truncate">{title}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                connected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-surface-600 bg-surface-850 text-slate-400',
              )}
            >
              <Radio className={cn('h-3 w-3', connected && 'animate-pulse')} />
              <span>{connected ? 'Live updates' : 'Connecting…'}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

