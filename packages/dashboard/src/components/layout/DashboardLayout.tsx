import {
  LayoutDashboard,
  Users,
  AppWindow,
  BarChart3,
  ScrollText,
  Settings,
  Mail,
  KeyRound,
  User,
  BookOpen,
  Zap,
} from 'lucide-react';
import { AppShell, type NavGroup, type NavItem } from './AppShell';

const groups: NavGroup[] = [
  {
    items: [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Overview', end: true },
      { to: '/dashboard/quickstart', icon: Zap, label: 'Quickstart' },
    ],
  },
  {
    label: 'Directory',
    items: [
      { to: '/dashboard/users', icon: Users, label: 'Users' },
      { to: '/dashboard/invites', icon: Mail, label: 'Invites' },
    ],
  },
  {
    label: 'Applications',
    items: [
      { to: '/dashboard/clients', icon: AppWindow, label: 'Clients' },
      { to: '/dashboard/api-keys', icon: KeyRound, label: 'API keys' },
      { to: '/dashboard/api-docs', icon: BookOpen, label: 'API docs' },
    ],
  },
  {
    label: 'Monitoring',
    items: [
      { to: '/dashboard/analytics', icon: BarChart3, label: 'Analytics' },
      { to: '/dashboard/audit-logs', icon: ScrollText, label: 'Audit logs' },
    ],
  },
];

const footerItems: NavItem[] = [
  { to: '/dashboard/settings', icon: Settings, label: 'Settings' },
  { to: '/', icon: User, label: 'My account', end: true },
];

export function DashboardLayout() {
  return (
    <AppShell area="Admin" groups={groups} footerItems={footerItems} />
  );
}
