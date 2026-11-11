import { User, Shield, MonitorSmartphone, LayoutDashboard } from 'lucide-react';
import { useAuthStore } from '@/stores/auth.store';
import { AppShell, type NavGroup, type NavItem } from './AppShell';

const groups: NavGroup[] = [
  {
    items: [
      { to: '/', icon: User, label: 'Profile', end: true },
      { to: '/security', icon: Shield, label: 'Security' },
      { to: '/sessions', icon: MonitorSmartphone, label: 'Sessions' },
    ],
  },
];

const adminItems: NavItem[] = [{ to: '/dashboard', icon: LayoutDashboard, label: 'Admin dashboard' }];

export function PortalLayout() {
  const { user } = useAuthStore();

  return (
    <AppShell
      area="Account"
      groups={groups}
      footerItems={user?.isAdmin ? adminItems : undefined}
      contentWidth="max-w-3xl"
    />
  );
}
