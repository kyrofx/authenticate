import { type CSSProperties, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, Loader2, RotateCw, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './Button';

/* ------------------------------------------------------------------ */
/* Skeleton and Spinner                                                 */
/* ------------------------------------------------------------------ */

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn('skeleton', className)} style={style} aria-hidden="true" />;
}

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 className={cn('h-4 w-4 animate-spin text-fg-muted', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Full-viewport placeholder used while the session is being checked. */
export function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-fg-subtle" aria-hidden="true" />
      <span className="sr-only">Loading Aegis</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Alert: inline banner                                                 */
/* ------------------------------------------------------------------ */

type AlertVariant = 'info' | 'success' | 'warning' | 'error';

const alertStyles: Record<AlertVariant, { box: string; icon: ReactNode }> = {
  info: { box: 'bg-info-muted border-info-border', icon: <Info className="text-info" /> },
  success: { box: 'bg-success-muted border-success-border', icon: <CircleCheck className="text-success" /> },
  warning: { box: 'bg-warning-muted border-warning-border', icon: <TriangleAlert className="text-warning" /> },
  error: { box: 'bg-error-muted border-error-border', icon: <CircleAlert className="text-error" /> },
};

export interface AlertProps {
  variant?: AlertVariant;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function Alert({ variant = 'info', title, children, action, className }: AlertProps) {
  const style = alertStyles[variant];

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-md border px-3.5 py-3 text-sm', style.box, className)}
    >
      <span className="mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4" aria-hidden="true">
        {style.icon}
      </span>
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium text-fg">{title}</p>}
        {children && <div className={cn('text-fg-muted', title && 'mt-0.5')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Empty and error states                                               */
/* ------------------------------------------------------------------ */

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-4 py-12 text-center', className)}>
      {icon && (
        <div
          className="mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-bg-subtle text-fg-muted [&>svg]:h-5 [&>svg]:w-5"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <p className="text-sm font-medium text-fg">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export interface ErrorStateProps {
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  isRetrying?: boolean;
  className?: string;
}

export function ErrorState({
  title = 'This did not load',
  description = 'The server did not answer as expected. Check your connection and try again.',
  onRetry,
  isRetrying,
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn('flex flex-col items-center px-4 py-12 text-center', className)}>
      <div
        className="mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-error-border bg-error-muted text-error"
        aria-hidden="true"
      >
        <CircleAlert className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium text-fg">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-5" icon={<RotateCw />} onClick={onRetry} isLoading={isRetrying}>
          Try again
        </Button>
      )}
    </div>
  );
}
