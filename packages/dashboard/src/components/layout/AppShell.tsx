import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronsUpDown, LogOut, Menu as MenuIcon, Moon, Sun, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useThemeStore } from '@/stores/theme.store';
import { Avatar, Menu, toast, type MenuItem } from '@/components/ui';
import logoSmall from '@/assets/logo-small.png';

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
  /** Shown beside the logo so it is clear which area you are in. */
  area: string;
  groups: NavGroup[];
  /** Pinned to the bottom of the navigation, above the account (settings, switching area). */
  footerItems?: NavItem[];
  /** Max width class for the content column. */
  contentWidth?: string;
}

function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-3 rounded-md px-3 text-sm transition-colors duration-normal',
          isActive ? 'bg-bg-subtle font-medium text-fg' : 'text-fg-muted hover:bg-bg-subtle hover:text-fg'
        )
      }
    >
      {({ isActive }) => (
        <>
          {/* The ember bar marks the current page, alongside weight and aria-current. */}
          <span
            className={cn(
              'absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent transition-opacity duration-normal',
              isActive ? 'opacity-100' : 'opacity-0'
            )}
            aria-hidden="true"
          />
          <item.icon
            className={cn('h-4 w-4 shrink-0', isActive ? 'text-accent-text' : 'text-fg-subtle group-hover:text-fg-muted')}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({
  area,
  groups,
  footerItems,
  onNavigate,
}: Omit<AppShellProps, 'contentWidth'> & { onNavigate?: () => void }) {
  const { logout, user } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();

  const accountItems: MenuItem[] = [
    {
      id: 'theme',
      label: theme === 'dark' ? 'Use light theme' : 'Use dark theme',
      icon: theme === 'dark' ? <Sun /> : <Moon />,
      onSelect: toggleTheme,
    },
    {
      id: 'logout',
      label: 'Sign out',
      icon: <LogOut />,
      separated: true,
      onSelect: () => {
        logout().catch(() => toast.error('Could not sign out', { description: 'Check your connection and try again.' }));
      },
    },
  ];

  const name = user?.displayName || user?.email || 'Account';

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2.5 px-5">
        <img src={logoSmall} alt="Aegis" className="logo-img h-[22px] w-auto" />
        <span className="rounded-sm border border-border px-1.5 py-px text-2xs font-medium text-fg-subtle">{area}</span>
      </div>

      <nav aria-label={`${area} navigation`} className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-3 pt-2">
        {groups.map((group, index) => (
          <div key={group.label || index} className={cn(index > 0 && 'mt-5')}>
            {group.label && <p className="mb-1.5 px-3 text-xs font-medium text-fg-subtle">{group.label}</p>}
            <ul className="space-y-0.5">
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
        <ul className="shrink-0 space-y-0.5 px-3 pb-3">
          {footerItems.map((item) => (
            <li key={item.to}>
              <NavItemLink item={item} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      )}

      <div className="shrink-0 border-t border-border p-2">
        <Menu
          label="Account"
          items={accountItems}
          side="top"
          align="start"
          width={232}
          trigger={(props) => (
            <button
              type="button"
              {...props}
              className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors duration-normal hover:bg-bg-subtle"
            >
              <Avatar src={user?.avatarUrl} name={user?.email} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg">{name}</span>
                <span className="block truncate text-xs text-fg-subtle">
                  {user?.displayName ? user.email : user?.isAdmin ? 'Administrator' : 'Member'}
                </span>
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <span className="sr-only">Open account menu</span>
            </button>
          )}
        />
      </div>
    </div>
  );
}

/**
 * Application frame shared by the admin dashboard and the user portal:
 * fixed sidebar on wide screens, a top bar with a slide-in drawer below lg.
 */
export function AppShell({ area, groups, footerItems, contentWidth = 'max-w-6xl' }: AppShellProps) {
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

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-bg-base">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-border bg-bg-surface lg:block">
        <SidebarContent {...sidebarProps} />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 animate-fade-in bg-bg-overlay"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${area} navigation`}
            className="absolute inset-y-0 left-0 w-[17rem] max-w-[85vw] border-r border-border bg-bg-surface shadow-lg animate-drawer-in"
          >
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
              className="absolute right-2 top-2.5 flex h-9 w-9 items-center justify-center rounded-md text-fg-muted hover:bg-bg-subtle hover:text-fg"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <SidebarContent {...sidebarProps} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-bg-surface px-3 lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            className="flex h-9 w-9 items-center justify-center rounded-md text-fg-muted hover:bg-bg-subtle hover:text-fg"
          >
            <MenuIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <img src={logoSmall} alt="Aegis" className="logo-img h-5 w-auto" />
          <span className="rounded-sm border border-border px-1.5 py-px text-2xs font-medium text-fg-subtle">{area}</span>
        </header>

        <main ref={mainRef} id="main-content" tabIndex={-1} className="scrollbar-thin flex-1 overflow-y-auto outline-none">
          <div className={cn('mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10', contentWidth)}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
