import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export interface MenuItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  /** Draw a divider above this item. */
  separated?: boolean;
}

export interface MenuProps {
  /** Accessible name for the menu, e.g. "Actions for ada@example.com". */
  label: string;
  items: MenuItem[];
  /** Renders the trigger. Spread the given props onto a button. */
  trigger: (props: {
    ref: (el: HTMLButtonElement | null) => void;
    onClick: () => void;
    onKeyDown: (e: ReactKeyboardEvent) => void;
    'aria-haspopup': 'menu';
    'aria-expanded': boolean;
    'aria-controls': string | undefined;
  }) => ReactNode;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
  width?: number;
}

/**
 * Dropdown menu rendered in a portal so table and card overflow never clips
 * it. Arrow keys move, Home/End jump, Escape closes and returns focus.
 */
export function Menu({ label, items, trigger, align = 'end', side = 'bottom', width = 208 }: MenuProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setPos(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const height = menuRef.current.offsetHeight;
    const margin = 8;

    let left = align === 'end' ? rect.right - width : rect.left;
    left = Math.min(Math.max(margin, left), window.innerWidth - width - margin);

    let top = side === 'bottom' ? rect.bottom + 4 : rect.top - height - 4;
    if (side === 'bottom' && top + height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - height - 4);
    } else if (side === 'top' && top < margin) {
      top = rect.bottom + 4;
    }

    setPos({ top, left });
  }, [open, align, side, width, items.length]);

  // Focus the first item once positioned.
  useEffect(() => {
    if (!open || !pos || !menuRef.current) return;
    if (!menuRef.current.contains(document.activeElement)) {
      menuRef.current.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
    }
  }, [open, pos]);

  useEffect(() => {
    if (!open) return;

    const handlePointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const handleDismiss = () => close(false);

    document.addEventListener('mousedown', handlePointer);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [open, close]);

  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const nodes = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') || []
    );
    const index = nodes.indexOf(document.activeElement as HTMLElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      nodes[(index + 1) % nodes.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nodes[(index - 1 + nodes.length) % nodes.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      nodes[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      nodes[nodes.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <>
      {trigger({
        ref: (el) => {
          triggerRef.current = el;
        },
        onClick: () => (open ? close(false) : setOpen(true)),
        onKeyDown: (e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        },
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? `${id}-menu` : undefined,
      })}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={`${id}-menu`}
            role="menu"
            aria-label={label}
            onKeyDown={handleMenuKeyDown}
            style={{
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              width,
              visibility: pos ? 'visible' : 'hidden',
            }}
            className="fixed z-[55] rounded-lg border border-border bg-bg-elevated p-1 shadow-md animate-menu-in"
          >
            {items.map((item) => (
              <div key={item.id} role="none">
                {item.separated && <div className="my-1 border-t border-border-muted" role="separator" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    close(true);
                    item.onSelect();
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors duration-fast',
                    'focus-visible:bg-bg-subtle focus-visible:outline-none hover:bg-bg-subtle disabled:opacity-50',
                    item.tone === 'danger' ? 'text-error' : 'text-fg'
                  )}
                >
                  {item.icon && (
                    <span
                      className={cn(
                        'shrink-0 [&>svg]:h-4 [&>svg]:w-4',
                        item.tone === 'danger' ? 'text-error' : 'text-fg-muted'
                      )}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </button>
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
