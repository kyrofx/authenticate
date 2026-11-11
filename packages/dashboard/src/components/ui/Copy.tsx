import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, ShieldAlert } from 'lucide-react';
import { cn, copyText } from '@/lib/utils';
import { Button, type ButtonProps } from './Button';
import { toast } from './Toast';

/** Copy with a two-second confirmation; reports failure instead of pretending. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  const copy = async (text: string) => {
    const ok = await copyText(text);
    if (!ok) {
      toast.error('Could not copy', { description: 'Select the text and copy it manually.' });
      return false;
    }
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
    return true;
  };

  return { copied, copy };
}

export interface CopyButtonProps {
  value: string;
  /** What is being copied, e.g. "client ID". Used for the accessible name. */
  label: string;
  /** Show a text label next to the icon. */
  showLabel?: boolean;
  variant?: ButtonProps['variant'];
  size?: 'sm' | 'md';
  className?: string;
}

export function CopyButton({ value, label, showLabel, variant = 'secondary', size = 'sm', className }: CopyButtonProps) {
  const { copied, copy } = useCopy();
  const icon = copied ? <Check className="text-success" /> : <Copy />;

  if (showLabel) {
    return (
      <Button variant={variant} size={size} icon={icon} onClick={() => copy(value)} className={className}>
        <span aria-live="polite">{copied ? 'Copied' : `Copy ${label}`}</span>
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => copy(value)}
      aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
      title={copied ? 'Copied' : `Copy ${label}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-normal hover:bg-bg-subtle hover:text-fg',
        size === 'sm' ? 'h-7 w-7' : 'h-9 w-9',
        '[&>svg]:h-3.5 [&>svg]:w-3.5',
        className
      )}
    >
      {icon}
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied' : ''}
      </span>
    </button>
  );
}

/** A labelled, read-only value with a copy button. For identifiers and secrets. */
export function CopyField({
  label,
  value,
  copyLabel,
  className,
}: {
  label: ReactNode;
  value: string;
  copyLabel: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="mb-1 text-xs font-medium text-fg-subtle">{label}</p>
      <div className="code-well flex items-start gap-2 py-1.5 pl-3 pr-1.5">
        <code className="min-w-0 flex-1 select-all break-all py-1 text-fg">{value}</code>
        <CopyButton value={value} label={copyLabel} />
      </div>
    </div>
  );
}

/** Truncated identifier with a copy button; for table cells and cards. */
export function CopyChip({ value, label, className }: { value: string; label: string; className?: string }) {
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1', className)}>
      <code className="code-inline min-w-0 truncate">{value}</code>
      <CopyButton value={value} label={label} />
    </span>
  );
}

/**
 * Frame for values that are shown exactly once. States the consequence in
 * words, not just colour, and holds the fields to copy.
 */
export function SecretPanel({
  title = 'Shown once',
  children,
  message = 'Copy this value now and store it somewhere safe. It cannot be shown again after you close this dialog.',
  className,
}: {
  title?: ReactNode;
  message?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('overflow-hidden rounded-lg border border-warning-border', className)}>
      <div className="flex items-start gap-2.5 bg-warning-muted px-3.5 py-3">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 text-sm">
          <p className="font-medium text-fg">{title}</p>
          <p className="mt-0.5 text-fg-muted">{message}</p>
        </div>
      </div>
      <div className="space-y-3 p-3.5">{children}</div>
    </div>
  );
}
