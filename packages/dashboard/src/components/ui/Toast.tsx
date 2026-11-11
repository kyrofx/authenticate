import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
  duration: number;
}

interface ToastState {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'>) => number;
  dismiss: (id: number) => void;
}

let nextId = 1;
const MAX_VISIBLE = 4;

const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId++;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }].slice(-MAX_VISIBLE) }));
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

interface ToastOptions {
  description?: string;
  duration?: number;
}

/**
 * Notifications for mutation results. Callable from anywhere, including
 * react-query callbacks:
 *
 *   toast.success('User created')
 *   toast.error('Could not delete the client', { description: message })
 */
export const toast = {
  success: (title: string, options?: ToastOptions) =>
    useToastStore.getState().push({ kind: 'success', title, duration: 4000, ...options }),
  error: (title: string, options?: ToastOptions) =>
    useToastStore.getState().push({ kind: 'error', title, duration: 8000, ...options }),
  info: (title: string, options?: ToastOptions) =>
    useToastStore.getState().push({ kind: 'info', title, duration: 5000, ...options }),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
};

const kindStyles: Record<ToastKind, { icon: JSX.Element; bar: string }> = {
  success: { icon: <CircleCheck className="h-4 w-4 text-success" aria-hidden="true" />, bar: 'bg-success' },
  error: { icon: <CircleAlert className="h-4 w-4 text-error" aria-hidden="true" />, bar: 'bg-error' },
  info: { icon: <Info className="h-4 w-4 text-info" aria-hidden="true" />, bar: 'bg-info' },
};

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const timer = useRef<number | null>(null);
  const remaining = useRef(item.duration);
  const startedAt = useRef(0);

  const start = () => {
    if (timer.current !== null) return;
    startedAt.current = Date.now();
    timer.current = window.setTimeout(() => dismiss(item.id), remaining.current);
  };

  const pause = () => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    remaining.current = Math.max(1000, remaining.current - (Date.now() - startedAt.current));
  };

  useEffect(() => {
    start();
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = kindStyles[item.kind];

  return (
    <div
      role={item.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={pause}
      onMouseLeave={start}
      onFocus={pause}
      onBlur={start}
      className="pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-lg border border-border bg-bg-elevated py-3 pl-4 pr-2 shadow-md animate-toast-in"
    >
      <span className={cn('absolute inset-y-0 left-0 w-[3px]', style.bar)} aria-hidden="true" />
      <span className="mt-0.5 shrink-0">{style.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-fg">{item.title}</p>
        {item.description && <p className="mt-0.5 break-words text-xs text-fg-muted">{item.description}</p>}
      </div>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Dismiss notification"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-bg-subtle hover:text-fg"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Mount once at the app root. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);

  return createPortal(
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:w-[24rem] sm:items-end"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>,
    document.body
  );
}
