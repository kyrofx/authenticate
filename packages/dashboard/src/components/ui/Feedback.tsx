import { type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, RotateCw, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './Button';

/* ------------------------------------------------------------------ */
/* Loading: static shapes, no animation, no spinner                     */
/* ------------------------------------------------------------------ */

/*
 * kn-skeleton, with one Aegis difference: the fill is bg-selected rather than
 * the system's bg-hover, which is nearly invisible on a raised panel. Mark the
 * region it stands in for aria-busy="true".
 */
export function Skeleton({ className }: { className?: string }) {
  return <span className={cn('block h-3 rounded-sm bg-bg-selected', className)} aria-hidden="true" />;
}

/** Shown while the session is being checked. Nothing to look at, so nothing moves. */
export function FullPageLoader() {
  return (
    <div className="min-h-[100dvh]" role="status" aria-busy="true">
      <span className="sr-only">Loading Aegis</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Alert (kn-alert): only the icon carries the status colour            */
/* ------------------------------------------------------------------ */

type AlertVariant = 'info' | 'success' | 'warning' | 'danger';

const alertIcons: Record<AlertVariant, ReactNode> = {
  info: <Info className="text-info" />,
  success: <CircleCheck className="text-success" />,
  warning: <TriangleAlert className="text-warning" />,
  danger: <CircleAlert className="text-danger" />,
};

export interface AlertProps {
  variant?: AlertVariant;
  /** One or two sentences in text. */
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function Alert({ variant = 'info', children, action, className }: AlertProps) {
  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      className={cn('alert flex items-start gap-2 rounded-md border bg-bg-raised p-3 text-small text-text', className)}
    >
      <span className="mt-px" aria-hidden="true">
        {alertIcons[variant]}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Empty and failed states: centred, one sentence, one action           */
/* ------------------------------------------------------------------ */

export interface EmptyStateProps {
  /** What belongs here, in one sentence: "No API keys." */
  message: ReactNode;
  /** The one action. An outlined button; the page keeps the only primary. */
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ message, action, className }: EmptyStateProps) {
  return (
    <div className={cn('grid justify-items-center gap-3 px-6 py-12 text-center', className)}>
      <p className="max-w-measure text-text-muted">{message}</p>
      {action}
    </div>
  );
}

export interface ErrorStateProps {
  /** What failed and why, in one or two sentences. */
  message: ReactNode;
  onRetry?: () => void;
  isRetrying?: boolean;
  className?: string;
}

export function ErrorState({ message, onRetry, isRetrying, className }: ErrorStateProps) {
  return (
    <div role="alert" className={cn('grid justify-items-center gap-3 px-6 py-12 text-center', className)}>
      <CircleAlert className="icon-lg text-danger" aria-hidden="true" />
      <p className="max-w-measure">{message}</p>
      {onRetry && (
        <Button icon={<RotateCw />} onClick={onRetry} isLoading={Boolean(isRetrying)} loadingLabel="Retrying">
          Retry
        </Button>
      )}
    </div>
  );
}
