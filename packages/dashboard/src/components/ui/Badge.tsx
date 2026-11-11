import { type HTMLAttributes, type ReactNode, forwardRef } from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info' | 'muted';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** Leading icon. Status badges should carry one so colour is not the only signal. */
  icon?: ReactNode;
}

const variants: Record<BadgeVariant, string> = {
  default: 'bg-accent-muted text-accent-text border-accent-border',
  success: 'bg-success-muted text-success border-success-border',
  warning: 'bg-warning-muted text-warning border-warning-border',
  error: 'bg-error-muted text-error border-error-border',
  info: 'bg-info-muted text-info border-info-border',
  muted: 'bg-bg-subtle text-fg-muted border-border',
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = 'default', icon, children, ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-px text-xs font-medium leading-5',
        variants[variant],
        className
      )}
      {...props}
    >
      {icon && (
        <span className="shrink-0 [&>svg]:h-3 [&>svg]:w-3" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </span>
  )
);

Badge.displayName = 'Badge';
