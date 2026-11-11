import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn, copyText } from '@/lib/utils';
import { Button, IconButton } from './Button';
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
      toast.error('Copy failed.', { description: 'Select the text and copy it manually.' });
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
  /** What is being copied, e.g. "client ID". Becomes the accessible name. */
  label: string;
  /** Show the label as text beside the icon. */
  showLabel?: boolean;
  className?: string;
}

export function CopyButton({ value, label, showLabel, className }: CopyButtonProps) {
  const { copied, copy } = useCopy();
  const icon = copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />;

  if (showLabel) {
    return (
      <Button size="sm" icon={icon} onClick={() => copy(value)} className={className}>
        <span aria-live="polite">{copied ? 'Copied' : `Copy ${label}`}</span>
      </Button>
    );
  }

  return (
    <>
      <IconButton
        size="sm"
        label={copied ? `Copied ${label}` : `Copy ${label}`}
        icon={icon}
        onClick={() => copy(value)}
        className={className}
      />
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied' : ''}
      </span>
    </>
  );
}

/**
 * kn-copy: a read-only value on an inset well with a copy button. `wrap` lets
 * a long secret break across lines instead of truncating (kn-secret).
 */
export function CopyField({
  label,
  value,
  copyLabel,
  wrap,
  className,
}: {
  label?: ReactNode;
  value: string;
  copyLabel: string;
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-1', className)}>
      {label && <p className="type-field-label">{label}</p>}
      <div
        className={cn(
          'flex min-h-control-md gap-2 rounded-md border border-border-strong bg-bg-inset pl-3 pr-1',
          wrap ? 'items-start py-1' : 'items-center'
        )}
      >
        <code
          className={cn(
            'type-code min-w-0 flex-1 select-all',
            wrap ? 'whitespace-normal py-1 [overflow-wrap:anywhere]' : 'truncate'
          )}
        >
          {value}
        </code>
        <CopyButton value={value} label={copyLabel} />
      </div>
    </div>
  );
}

/**
 * kn-secret: values that are shown exactly once, with the line that says so.
 * Put it in a Modal with dismissible={false} and a single "I have saved it" button.
 */
export function Secret({
  children,
  message = 'This value is shown once.',
  className,
}: {
  children: ReactNode;
  message?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-2', className)}>
      {children}
      <p className="text-small text-text-muted">{message}</p>
    </div>
  );
}
