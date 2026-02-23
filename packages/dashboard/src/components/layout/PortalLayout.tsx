import { NavLink, Outlet } from 'react-router-dom';
import { User, Shield, Monitor, LogOut, LayoutDashboard } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import logoSmall from '@/assets/logo-small.png';

const navItems = [
  { to: '/', icon: User, label: 'Profile', end: true },
  { to: '/security', icon: Shield, label: 'Security' },
  { to: '/sessions', icon: Monitor, label: 'Sessions' },
];

export function PortalLayout() {
  const { logout, user } = useAuthStore();

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 h-screen bg-bg-surface border-r border-border flex flex-col">
        <div className="p-6">
          <img src={logoSmall} alt="Aegis" className="h-7" />
        </div>

        <nav className="flex-1 px-3">
          <ul className="space-y-1">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-3 py-2 rounded-sm text-sm transition-colors',
                      isActive
                        ? 'bg-accent-muted text-accent'
                        : 'text-fg-muted hover:bg-bg-subtle hover:text-fg'
                    )
                  }
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="px-3 pb-3">
          <ul className="space-y-1">
            {user?.isAdmin && (
              <li>
                <NavLink
                  to="/dashboard"
                  className="flex items-center gap-3 px-3 py-2 rounded-sm text-sm text-fg-muted hover:bg-bg-subtle hover:text-fg transition-colors"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Admin Dashboard
                </NavLink>
              </li>
            )}
            <li>
              <button
                onClick={() => logout()}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-sm text-sm text-fg-muted hover:bg-bg-subtle hover:text-fg transition-colors"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </li>
          </ul>
        </div>

        <div className="p-4 border-t border-border">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-sm bg-accent-muted flex items-center justify-center text-accent text-sm font-medium">
              {user?.email?.[0]?.toUpperCase() || '?'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm truncate">{user?.displayName || user?.email}</p>
              <p className="text-xs text-fg-subtle">{user?.email}</p>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto bg-bg-base">
        <div className="max-w-3xl mx-auto p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
