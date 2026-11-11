import { type ReactNode } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn, formatNumber } from '@/lib/utils';
import { Card } from './Card';
import { Skeleton } from './Feedback';

export interface StatCardProps {
  title: string;
  value: number | string;
  change?: number;
  changeLabel?: string;
  icon?: ReactNode;
  isLoading?: boolean;
  className?: string;
}

export function StatCard({ title, value, change, changeLabel, icon, isLoading, className }: StatCardProps) {
  const formattedValue = typeof value === 'number' ? formatNumber(value) : value;
  const isPositive = change !== undefined && change >= 0;

  return (
    <Card className={cn('p-4 sm:p-5', className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">{title}</p>
        {icon && (
          <span className="text-fg-subtle [&>svg]:h-4 [&>svg]:w-4" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      {isLoading ? (
        <Skeleton className="mt-3 h-9 w-20" />
      ) : (
        <p className="tabular mt-2 font-serif text-4xl leading-none text-fg">{formattedValue}</p>
      )}
      {change !== undefined && !isLoading && (
        <div className={cn('mt-3 flex items-center gap-1 text-xs', isPositive ? 'text-success' : 'text-error')}>
          {isPositive ? (
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {isPositive ? '+' : ''}
            {change.toFixed(1)}%{changeLabel && <span className="ml-1 text-fg-muted">{changeLabel}</span>}
          </span>
        </div>
      )}
    </Card>
  );
}
