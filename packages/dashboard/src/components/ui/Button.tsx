import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * KyroNET buttons (kn-btn):
 *   default       outlined, the tertiary action
 *   primary       accent fill: the single primary action of a view, never two
 *   solid         text fill with a bg label: the secondary emphasis, and the
 *                 main action inside dialogs so the page keeps the only orange
 *   quiet         no edge until hover: toolbars and row actions
 *   danger        rose label on the outlined button: anything destructive
 *   danger-solid  only the confirm button of an irreversible confirm dialog
 */
export type ButtonVariant = 'default' | 'primary' | 'solid' | 'quiet' | 'danger' | 'danger-solid';
type Size = 'sm' | 'md' | 'lg';

const base =
  'press inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md border ' +
  'font-medium transition-[background-color,transform] duration-80 ' +
  'disabled:cursor-not-allowed disabled:border-border disabled:bg-transparent disabled:text-text-subtle';

const variants: Record<ButtonVariant, string> = {
  default: 'border-border-strong bg-transparent text-text enabled:hover:bg-bg-hover enabled:active:bg-bg-selected',
  primary:
    'border-accent bg-accent text-on-accent enabled:hover:border-accent-hover enabled:hover:bg-accent-hover enabled:active:border-accent enabled:active:bg-accent',
  solid: 'border-text bg-text text-bg enabled:hover:border-text-muted enabled:hover:bg-text-muted',
  quiet: 'border-transparent bg-transparent text-text enabled:hover:bg-bg-hover enabled:active:bg-bg-selected',
  danger: 'border-border-strong bg-transparent text-danger enabled:hover:bg-bg-hover enabled:active:bg-bg-selected',
  'danger-solid':
    'border-danger bg-danger text-on-danger enabled:hover:border-danger-hover enabled:hover:bg-danger-hover',
};

// md is 32px, and 40px below 640px where it is a touch target.
const sizes: Record<Size, string> = {
  sm: 'h-control-sm px-2 text-small',
  md: 'h-control-lg px-3 text-body sm:h-control-md',
  lg: 'h-control-lg px-4 text-body',
};

/**
 * A button that is working is disabled, aria-busy, and its label changes to
 * the present participle. There is no spinner, so the label is required
 * whenever isLoading is passed.
 */
type LoadingProps =
  | { isLoading?: undefined; loadingLabel?: undefined }
  | { isLoading: boolean; loadingLabel: string };

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  LoadingProps & {
    variant?: ButtonVariant;
    size?: Size;
    /** Leading icon. Prefer a text label alone; reserve this for Retry and Copy. */
    icon?: ReactNode;
    block?: boolean;
  };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'default',
      size = 'md',
      isLoading,
      loadingLabel,
      disabled,
      icon,
      block,
      children,
      type = 'button',
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(base, variants[variant], sizes[size], block && 'w-full', className)}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      {...props}
    >
      {icon && !isLoading && <span aria-hidden="true">{icon}</span>}
      {isLoading ? loadingLabel : children}
    </button>
  )
);

Button.displayName = 'Button';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name; also the tooltip. */
  label: string;
  icon: ReactNode;
  /** sm (24px) inside table rows and toolbars; md (32px, 40px below 640px for touch) elsewhere. */
  size?: 'sm' | 'md';
  isLoading?: boolean;
}

/**
 * Icon-only quiet button (kn-btn-icon kn-btn-quiet). It has no danger tone: a
 * status colour always sits beside a word, and an icon alone has none.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, icon, size = 'md', isLoading, disabled, className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(
        'press inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-transparent',
        'transition-[background-color,transform] duration-80 enabled:hover:bg-bg-hover enabled:active:bg-bg-selected',
        'text-text-muted enabled:hover:text-text disabled:cursor-not-allowed disabled:text-text-subtle',
        size === 'sm' ? 'h-control-sm w-control-sm' : 'h-control-lg w-control-lg sm:h-control-md sm:w-control-md',
        className
      )}
      {...props}
    >
      {icon}
    </button>
  )
);

IconButton.displayName = 'IconButton';
