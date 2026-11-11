import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  /** The name of the page. One h1 per screen. */
  title: ReactNode;
  /** Toolbar on the right. At most one primary button in the whole view. */
  actions?: ReactNode;
  className?: string;
}

/** kn-pagehead: one h1 with a 2px rule in text beneath it. No tagline. */
export function PageHeader({ title, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex items-end justify-between gap-4 border-b-2 border-text pb-4 max-sm:flex-col max-sm:items-stretch',
        className
      )}
    >
      <h1 className="text-h1 max-sm:text-h1-sm">{title}</h1>
      {actions && <div className="flex items-center gap-2 max-sm:flex-wrap">{actions}</div>}
    </header>
  );
}
