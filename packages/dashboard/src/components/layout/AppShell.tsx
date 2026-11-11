import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronsUpDown, Menu as MenuIcon, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useThemeStore } from '@/stores/theme.store';
import { Avatar, Badge, IconButton, Logo, Menu, toast, type MenuItem } from '@/components/ui';

export interface NavItem {
  to: string;
  icon: LucideIcon;
  label: string;
  end?: boolean;
}

export interface NavGroup {
  /** Omit for the ungrouped items at the top. */
  label?: string;
  items: NavItem[];
}

export interface AppShellProps {
  /** Shown beside the wordmark so it is clear which area you are in. */
  area: string;
  groups: NavGroup[];
  /** Pinned to the bottom of the navigation, above the account. */
  footerItems?: NavItem[];
}

/* kn-nav item: 32px, a 2px left marker, bg-selected and weight 500 when current. */
function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex h-control-md items-center gap-2 border-l-2 px-4 transition-colors duration-80',
          isActive
            ? 'border-accent bg-bg-selected font-medium text-text'
            : 'border-transparent text-text-muted hover:bg-bg-hover hover:text-text'
        )
      }
    >
      <item.icon aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}

function SidebarContent({ area, groups, footerItems, onNavigate }: AppShellProps & { onNavigate?: () => void }) {
  const { logout, user } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();

  const accountItems: MenuItem[] = [
    {
      id: 'theme',
      label: theme === 'dark' ? 'Use light theme' : 'Use dark theme',
      onSelect: toggleTheme,
    },
    {
      id: 'logout',
      label: 'Sign out',
      separated: true,
      onSelect: () => {
        logout().catch(() =>
          toast.error('Sign-out failed.', { description: 'Check your connection and try again.' })
        );
      },
    },
  ];

  const name = user?.displayName || user?.email || 'Account';

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        {/* The PNG carries transparent padding: a 32px box draws the letters at about 15px. */}
        <Logo className="-ml-2 h-8 w-auto" />
        <Badge>{area}</Badge>
      </div>

      <nav aria-label={`${area} navigation`} className="flex-1 overflow-y-auto py-2">
        {groups.map((group, index) => (
          <div key={group.label || index}>
            {group.label && <p className="type-label px-4 pb-1 pt-3">{group.label}</p>}
            <ul>
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavItemLink item={item} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {footerItems && footerItems.length > 0 && (
        <ul className="shrink-0 border-t py-2">
          {footerItems.map((item) => (
            <li key={item.to}>
              <NavItemLink item={item} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      )}

      <div className="shrink-0 border-t p-2">
        <Menu
          label="Account"
          items={accountItems}
          side="top"
          align="start"
          width={224}
          trigger={(props) => (
            <button
              type="button"
              {...props}
              className="flex h-control-lg w-full items-center gap-2 rounded-md px-2 text-left transition-colors duration-80 hover:bg-bg-hover"
            >
              <Avatar src={user?.avatarUrl} name={user?.email} />
              <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
              <ChevronsUpDown className="text-text-muted" aria-hidden="true" />
              <span className="sr-only">Open account menu</span>
            </button>
          )}
        />
      </div>
    </div>
  );
}

/**
 * kn-shell: a 240px sidebar on bg-raised, a 48px top bar, and content up to
 * 1200px, left-aligned. Below 1024px the sidebar is a drawer opened from the
 * menu button in the top bar. Shared by the admin dashboard and the portal.
 */
export function AppShell({ area, groups, footerItems }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Each page starts at the top.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;

    const menuButton = menuButtonRef.current;
    drawerRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleBreakpoint = () => {
      if (mq.matches) setDrawerOpen(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    mq.addEventListener('change', handleBreakpoint);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      mq.removeEventListener('change', handleBreakpoint);
      document.body.style.overflow = '';
      menuButton?.focus();
    };
  }, [drawerOpen]);

  const sidebarProps = { area, groups, footerItems };

  // Mono breadcrumb for the top bar: "aegis / admin / users".
  const segments = location.pathname.split('/').filter(Boolean);
  const leaf = segments[segments.length - 1];
  const home = groups[0]?.items[0]?.label.toLowerCase() || '';
  const crumbs = ['aegis', area.toLowerCase(), !leaf || leaf === 'dashboard' ? home : leaf].join(' / ');

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-bg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:border focus:border-border-strong focus:bg-bg-raised focus:px-3 focus:py-2 focus:font-medium"
      >
        Skip to content
      </a>

      <aside id="app-nav-desktop" className="hidden w-sidebar shrink-0 border-r bg-bg-raised lg:block">
        <SidebarContent {...sidebarProps} />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-[44] lg:hidden">
          <div className="absolute inset-0 animate-fade bg-scrim" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div
            ref={drawerRef}
            id="app-nav"
            role="dialog"
            aria-modal="true"
            aria-label={`${area} navigation`}
            className="absolute inset-y-0 left-0 z-[45] w-sidebar max-w-[85vw] animate-drawer border-r border-border-strong bg-bg-raised"
          >
            <IconButton
              label="Close navigation"
              icon={<X aria-hidden="true" />}
              onClick={() => setDrawerOpen(false)}
              className="absolute right-2 top-2"
            />
            <SidebarContent {...sidebarProps} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4 lg:px-6">
          <IconButton
            ref={menuButtonRef}
            label="Open navigation"
            icon={<MenuIcon aria-hidden="true" />}
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="app-nav"
            className="lg:hidden"
          />
          <span className="type-data truncate text-text-muted">{crumbs}</span>
        </header>

        <main ref={mainRef} id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto">
          <div className="w-full max-w-content px-4 pb-12 pt-8 lg:px-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
