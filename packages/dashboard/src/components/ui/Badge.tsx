import { type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** `accent` only flags something the person must act on. Everything else is neutral. */
  variant?: 'neutral' | 'accent';
}

/** kn-badge: neutral, mono, uppercase, outlined. Never a status fill. */
export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-[20px] shrink-0 items-center whitespace-nowrap rounded-sm border px-1 font-mono text-label uppercase',
        variant === 'accent'
          ? 'border-transparent bg-accent-subtle text-accent-text'
          : 'border-border-strong text-text-muted',
        className
      )}
      {...props}
    />
  );
}

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'off';

const tones: Record<StatusTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
  off: 'text-text-muted',
};

export interface StatusProps extends HTMLAttributes<HTMLSpanElement> {
  tone: StatusTone;
  /** A 16px icon in place of the dot. The word is still required. */
  icon?: ReactNode;
}

/** kn-status: a dot or icon plus a word, in the status colour. Colour never appears without the word. */
export function Status({ tone, icon, className, children, ...props }: StatusProps) {
  return (
    <span
      className={cn('inline-flex items-center whitespace-nowrap text-small', icon ? 'gap-1' : 'gap-2', tones[tone], className)}
      {...props}
    >
      {icon ? (
        <span aria-hidden="true">{icon}</span>
      ) : (
        <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-current" aria-hidden="true" />
      )}
      {children}
    </span>
  );
}
