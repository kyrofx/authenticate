import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Primary action(s), right-aligned on wide screens and stacked under the title on phones. */
  actions?: ReactNode;
  className?: string;
}

/** The one page header pattern: serif title, one line of context, primary action. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        <h1 className="text-3xl leading-none text-fg sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-prose text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Icon tile used at the start of settings-style card headers. */
export function IconTile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border-muted bg-bg-subtle text-fg-muted [&>svg]:h-[18px] [&>svg]:w-[18px]',
        className
      )}
      aria-hidden="true"
    >
      {children}
    </div>
  );
}
