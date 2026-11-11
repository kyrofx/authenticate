import { type HTMLAttributes, type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './Button';
import { Skeleton } from './Feedback';

/*
 * kn-table: 36px rows divided by hairlines, a raised header row in the label
 * style, no zebra. The wrapper scrolls sideways so a wide table never pushes
 * the page. Borders are separate (spacing 0) rather than collapsed so the
 * sticky actions column keeps its hairline.
 */
export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table
        className={cn('w-full border-separate border-spacing-0 text-left [&_tbody_tr:last-child>td]:border-b-0', className)}
        {...props}
      />
    </div>
  );
}

export function TableHeader(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead {...props} />;
}

export function TableBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...props} />;
}

export function TableRow({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('[tbody>&:hover>td]:bg-bg-hover', className)} {...props} />;
}

interface CellExtras {
  /** Numeric column: right-aligned. Cells are set in the data style. */
  numeric?: boolean;
  /** Row actions column: stays in view at the right edge while the table scrolls sideways. */
  actions?: boolean;
}

export function TableHead({
  className,
  numeric,
  actions,
  scope = 'col',
  ...props
}: ThHTMLAttributes<HTMLTableCellElement> & CellExtras) {
  return (
    <th
      scope={scope}
      className={cn(
        'type-label h-row whitespace-nowrap border-b bg-bg-raised px-3',
        numeric && 'text-right',
        actions && 'sticky right-0',
        className
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  numeric,
  actions,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement> & CellExtras) {
  return (
    <td
      className={cn(
        'h-row whitespace-nowrap border-b px-3',
        numeric && 'type-data text-right',
        actions && 'sticky right-0 bg-bg text-right',
        className
      )}
      {...props}
    />
  );
}

/** Static skeleton rows sized like the cells they stand in for. Mark the region aria-busy. */
export function TableSkeleton({ columns, rows = 5 }: { columns: number; rows?: number }) {
  const widths = ['w-3/4', 'w-1/2', 'w-1/2', 'w-1/4'];

  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} aria-hidden="true">
          {Array.from({ length: columns }).map((_, c) => (
            <td key={c} className="h-row border-b px-3">
              <Skeleton className={widths[(r + c * 3) % widths.length]} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** A full-width cell for the empty and failed states of a table body. */
export function TableMessage({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={columns}>{children}</td>
    </tr>
  );
}

export interface PaginationProps {
  /** Zero-based page index. */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}

/** kn-pagination: the range on the left, Previous and Next on the right. */
export function Pagination({ page, pageSize, total, onPageChange, className }: PaginationProps) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;

  const first = page * pageSize + 1;
  const last = Math.min(total, (page + 1) * pageSize);

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex min-h-12 items-center justify-between gap-4 border-t px-3', className)}
    >
      <p className="type-data text-text-muted" aria-live="polite">
        {first.toLocaleString('en-US')}–{last.toLocaleString('en-US')} of {total.toLocaleString('en-US')}
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onPageChange(Math.max(0, page - 1))} disabled={page === 0}>
          Previous
        </Button>
        <Button
          size="sm"
          onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))}
          disabled={page >= totalPages - 1}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
