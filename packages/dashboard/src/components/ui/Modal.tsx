import { type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { Button } from './Button';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open dialogs, innermost last. Only the top one answers Escape and traps Tab,
// so a confirm opened over another dialog behaves.
const openStack: string[] = [];
let scrollLocks = 0;

function lockScroll() {
  if (scrollLocks === 0) {
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
  }
  scrollLocks += 1;
}

function unlockScroll() {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) {
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  }
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  /** First paragraph of the body: the consequence, or what the dialog is for. */
  description?: ReactNode;
  children?: ReactNode;
  /** Pinned below the scrolling body. Every dialog closes from a button here. */
  footer: ReactNode;
  /** 480px by default; lg (640px) for the client configuration forms. */
  size?: 'md' | 'lg';
  /**
   * Set false for the shown-once secret dialog: it does not close on a scrim
   * click or Escape, only from its one button.
   */
  dismissible?: boolean;
  role?: 'dialog' | 'alertdialog';
  className?: string;
}

/*
 * kn-dialog over kn-scrim: bg-raised with a border-strong edge, over the page
 * colour at 70%. No elevation and no blur. A bottom sheet below 640px.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  dismissible = true,
  role = 'dialog',
  className,
}: ModalProps) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const scrimPressed = useRef(false);

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    openStack.push(id);
    lockScroll();

    // Move focus inside: an element marked data-autofocus wins, then the first
    // field, then the first control, and only then the panel itself.
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const preferred =
        panel.querySelector<HTMLElement>('[data-autofocus]') ||
        panel.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])') ||
        panel.querySelector<HTMLElement>(FOCUSABLE);
      (preferred || panel).focus({ preventScroll: true });
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== id) return;

      if (e.key === 'Escape') {
        e.stopPropagation();
        if (dismissibleRef.current) onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab' || !panelRef.current) return;

      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
      if (focusable.length === 0) {
        e.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!panelRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const index = openStack.lastIndexOf(id);
      if (index !== -1) openStack.splice(index, 1);
      unlockScroll();
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen, id]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-40 grid animate-fade place-items-center bg-scrim p-4 max-sm:items-end max-sm:justify-items-stretch max-sm:p-0"
      onMouseDown={(e) => {
        scrimPressed.current = e.target === e.currentTarget;
      }}
      onMouseUp={(e) => {
        if (dismissible && scrimPressed.current && e.target === e.currentTarget) onClose();
        scrimPressed.current = false;
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        tabIndex={-1}
        className={cn(
          'surface-raised flex max-h-full w-full animate-enter flex-col overflow-hidden rounded-lg border border-border-strong bg-bg-raised',
          'max-sm:max-h-[90%] max-sm:max-w-none max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0',
          size === 'lg' ? 'max-w-dialog-lg' : 'max-w-dialog',
          className
        )}
      >
        <div className="shrink-0 border-b px-6 py-4">
          <h2 id={`${id}-title`} className="text-h3">
            {title}
          </h2>
        </div>
        {(description || children) && (
          <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-6 py-4">
            {description && <p id={`${id}-desc`}>{description}</p>}
            {children}
          </div>
        )}
        <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-3 max-sm:flex-col-reverse max-sm:[&>button]:w-full">
          {footer}
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ */
/* ConfirmDialog                                                        */
/* ------------------------------------------------------------------ */

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Names the action and the object: "Delete API key 'Directory sync'". */
  title: ReactNode;
  /** The consequence, in one sentence. Irreversible actions end with "This cannot be undone." */
  description: ReactNode;
  /** The verb with its object: "Delete key". */
  confirmLabel: string;
  /** The same in the present participle, shown while the request is in flight: "Deleting key". */
  confirmingLabel: string;
  /**
   * neutral       not destructive (solid)
   * danger        destructive but it can be undone (rose label on the outlined button)
   * irreversible  cannot be undone: the one place the solid danger button is allowed
   */
  tone?: 'neutral' | 'danger' | 'irreversible';
  isLoading?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  confirmingLabel,
  tone = 'neutral',
  isLoading,
}: ConfirmDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={isLoading ? () => {} : onClose}
      role="alertdialog"
      title={title}
      description={description}
      footer={
        <>
          {/* Cancel takes initial focus so Enter never confirms by accident. */}
          <Button onClick={onClose} disabled={isLoading} data-autofocus>
            Cancel
          </Button>
          <Button
            variant={tone === 'irreversible' ? 'danger-solid' : tone === 'danger' ? 'danger' : 'solid'}
            onClick={onConfirm}
            isLoading={Boolean(isLoading)}
            loadingLabel={confirmingLabel}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
