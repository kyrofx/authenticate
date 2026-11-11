import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
  /** Milliseconds before it dismisses itself; 0 stays until dismissed. */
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
  /** A second sentence: what to do next. */
  description?: string;
}

/**
 * Notifications for mutation results, callable from anywhere:
 *
 *   toast.success('User created.')
 *   toast.error('The client was not deleted.', { description: message })
 *
 * Success dismisses after about five seconds. Errors stay until dismissed.
 */
export const toast = {
  success: (title: string, options?: ToastOptions) =>
    useToastStore.getState().push({ kind: 'success', title, duration: 5000, ...options }),
  error: (title: string, options?: ToastOptions) =>
    useToastStore.getState().push({ kind: 'error', title, duration: 0, ...options }),
  info: (title: string, options?: ToastOptions) =>
    useToastStore.getState().push({ kind: 'info', title, duration: 5000, ...options }),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
};

const icons: Record<ToastKind, JSX.Element> = {
  success: <CircleCheck className="mt-px text-success" aria-hidden="true" />,
  error: <CircleAlert className="mt-px text-danger" aria-hidden="true" />,
  info: <Info className="mt-px text-info" aria-hidden="true" />,
};

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const timer = useRef<number | null>(null);
  const remaining = useRef(item.duration);
  const startedAt = useRef(0);

  const start = () => {
    if (item.duration === 0 || timer.current !== null) return;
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

  return (
    <div
      role={item.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={pause}
      onMouseLeave={start}
      onFocus={pause}
      onBlur={start}
      className="pointer-events-auto flex w-full animate-enter items-start gap-2 rounded-md border border-border-strong bg-bg-raised p-3 text-small text-text"
    >
      {icons[item.kind]}
      <span className="min-w-0 flex-1 break-words">
        {item.title}
        {item.description && <> {item.description}</>}
      </span>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Dismiss"
        className="-my-px grid h-[20px] w-[20px] shrink-0 place-items-center rounded-sm text-text-muted hover:bg-bg-hover hover:text-text"
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}

/** kn-toast-stack: bottom right, bottom centre on phones. Mount once at the app root. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);

  return createPortal(
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-6 right-6 z-50 grid w-full max-w-toast gap-2 max-sm:bottom-4 max-sm:left-4 max-sm:right-4 max-sm:w-auto max-sm:max-w-none"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>,
    document.body
  );
}
