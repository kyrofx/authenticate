import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * Charts are monochrome: text-muted marks, with accent kept for the current
 * period only. Where two series must be told apart, the first is text-muted
 * solid and the second is danger dashed, and the legend names each in words.
 */

export function ChartLegend({ first, second, className }: { first: string; second: string; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-4 text-small text-text-muted', className)}>
      <span className="inline-flex items-center gap-2">
        <span className="w-4 border-t-2 border-text-muted" aria-hidden="true" />
        {first}
      </span>
      <span className="inline-flex items-center gap-2">
        <span className="w-4 border-t-2 border-dashed border-danger" aria-hidden="true" />
        {second}
      </span>
    </div>
  );
}

export interface RankedItem {
  label: string;
  value: number;
}

/**
 * Ranked horizontal bars: one row per item, the label, a text-muted bar
 * scaled to the largest value, and the count in the data style. Used in place
 * of pies and donuts, which need a colour per slice.
 */
export function RankedBars({
  items,
  unit,
  className,
}: {
  items: RankedItem[];
  /** Named for assistive tech: "sign-ins". */
  unit: string;
  className?: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ul className={cn('grid', className)}>
      {items.map((item) => (
        <li
          key={item.label}
          className="grid min-h-row grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-3 border-b last:border-b-0"
        >
          <span className="truncate">{item.label}</span>
          <span className="h-2 rounded-sm bg-bg-inset" aria-hidden="true">
            <span
              className="block h-full rounded-sm bg-text-muted"
              style={{ width: `${Math.max(1, (item.value / max) * 100)}%` }}
            />
          </span>
          <span className="type-data min-w-12 text-right">
            {item.value.toLocaleString('en-US')}
            <span className="sr-only"> {unit}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A fixed-height slot so loading, empty, failed and drawn states do not shift the page. */
export function ChartFrame({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('h-[240px]', className)}>{children}</div>;
}
