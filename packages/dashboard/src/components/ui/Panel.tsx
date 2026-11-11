import { type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** kn-panel: a hairline box with radius-lg. Rules, not boxes: no fill, no elevation. */
export function Panel({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={cn('panel overflow-hidden rounded-lg border', className)} {...props} />;
}

/** kn-panel-head: a 40px raised bar with the title on the left and one slot on the right. */
export function PanelHead({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex min-h-control-lg flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-bg-raised px-4 py-2',
        className
      )}
      {...props}
    />
  );
}

export function PanelTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-h3', className)} {...props} />;
}

export function PanelBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-4', className)} {...props} />;
}

/** Bottom bar of a panel: pagination or a form's actions. */
export function PanelFoot({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex min-h-12 items-center gap-2 border-t px-4 py-2', className)} {...props} />;
}

/* ------------------------------------------------------------------ */
/* Stats (kn-stats): one grouped strip with dividers, not separate cards */
/* ------------------------------------------------------------------ */

export function Stats({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'grid overflow-hidden rounded-lg border max-sm:grid-cols-1 sm:grid-flow-col sm:auto-cols-fr',
        className
      )}
      {...props}
    />
  );
}

export interface StatProps {
  label: string;
  value: ReactNode;
  /** One line of context in the data style. */
  context?: ReactNode;
  isLoading?: boolean;
}

export function Stat({ label, value, context, isLoading }: StatProps) {
  return (
    <div
      className="grid gap-2 border-l p-4 first:border-l-0 max-sm:border-l-0 max-sm:border-t max-sm:first:border-t-0"
      aria-busy={isLoading || undefined}
    >
      <span className="type-label">{label}</span>
      {isLoading ? (
        <span className="block h-[44px] w-24 rounded-sm bg-bg-selected" aria-hidden="true" />
      ) : (
        <span className="tabular text-h1 max-sm:text-h1-sm">{value}</span>
      )}
      {context && <span className="type-data text-text-muted">{context}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section: title and description on the left, controls on the right    */
/* ------------------------------------------------------------------ */

export function Section({
  title,
  description,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'grid gap-4 border-t py-6 first:border-t-0 first:pt-0 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8',
        className
      )}
    >
      <div className="grid content-start gap-2">
        <h2 className="text-h3">{title}</h2>
        {description && <p className="text-small text-text-muted">{description}</p>}
      </div>
      <div className="min-w-0 max-w-measure">{children}</div>
    </section>
  );
}
