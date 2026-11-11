import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'destructive-solid';
type Size = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium rounded-md select-none ' +
  'transition-colors duration-normal ' +
  'disabled:opacity-50 disabled:cursor-not-allowed aria-disabled:opacity-50';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-active',
  secondary:
    'bg-bg-surface text-fg border border-border hover:bg-bg-subtle hover:border-border-strong active:bg-bg-elevated',
  ghost: 'bg-transparent text-fg-muted hover:bg-bg-subtle hover:text-fg',
  destructive:
    'bg-transparent text-error border border-error-border hover:bg-error-muted',
  'destructive-solid':
    'bg-error-solid text-error-solid-fg hover:bg-error-solid-hover',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-3.5 text-sm',
  lg: 'h-11 px-5 text-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  isLoading?: boolean;
  /** Icon rendered before the label; replaced by a spinner while loading. */
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = 'primary', size = 'md', isLoading, disabled, icon, children, type = 'button', ...props },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4" aria-hidden="true">{icon}</span>
      )}
      {children}
    </button>
  )
);

Button.displayName = 'Button';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name; also shown as the native tooltip. */
  label: string;
  icon: ReactNode;
  size?: 'sm' | 'md';
  tone?: 'default' | 'danger';
  isLoading?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, icon, size = 'md', tone = 'default', isLoading, disabled, className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-normal',
        'hover:bg-bg-subtle disabled:opacity-50 disabled:cursor-not-allowed',
        tone === 'danger' ? 'hover:text-error' : 'hover:text-fg',
        size === 'sm' ? 'h-7 w-7' : 'h-9 w-9',
        '[&>svg]:h-4 [&>svg]:w-4',
        className
      )}
      {...props}
    >
      {isLoading ? <Loader2 className="animate-spin" aria-hidden="true" /> : icon}
    </button>
  )
);

IconButton.displayName = 'IconButton';
