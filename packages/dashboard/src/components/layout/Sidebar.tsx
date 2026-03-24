import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  AppWindow,
  BarChart3,
  ScrollText,
  Settings,
  LogOut,
  Mail,
  Key,
  User,
  BookOpen,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import logoSmall from '@/assets/logo-small.png';

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Overview', end: true },
  { to: '/dashboard/quickstart', icon: Zap, label: 'Quickstart' },
  { to: '/dashboard/users', icon: Users, label: 'Users' },
  { to: '/dashboard/clients', icon: AppWindow, label: 'Clients' },
  { to: '/dashboard/invites', icon: Mail, label: 'Invites' },
  { to: '/dashboard/api-keys', icon: Key, label: 'API Keys' },
  { to: '/dashboard/api-docs', icon: BookOpen, label: 'API Docs' },
  { to: '/dashboard/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/dashboard/audit-logs', icon: ScrollText, label: 'Audit Logs' },
];

const bottomNavItems = [
  { to: '/dashboard/settings', icon: Settings, label: 'Settings' },
];

export function Sidebar() {
  const { logout, user } = useAuthStore();

  return (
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
          <li>
            <NavLink
              to="/"
              className="flex items-center gap-3 px-3 py-2 rounded-sm text-sm text-fg-muted hover:bg-bg-subtle hover:text-fg transition-colors"
            >
              <User className="h-4 w-4" />
              User Portal
            </NavLink>
          </li>
          {bottomNavItems.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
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
            <p className="text-sm truncate">{user?.email}</p>
            <p className="text-xs text-fg-subtle">
              {user?.isAdmin ? 'Administrator' : 'User'}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
