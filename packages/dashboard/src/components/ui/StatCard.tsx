import { type ReactNode } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn, formatNumber } from '@/lib/utils';
import { Card } from './Card';

export interface StatCardProps {
  title: string;
  value: number | string;
  change?: number;
  changeLabel?: string;
  icon?: ReactNode;
  className?: string;
}

export function StatCard({ title, value, change, changeLabel, icon, className }: StatCardProps) {
  const formattedValue = typeof value === 'number' ? formatNumber(value) : value;
  const isPositive = change !== undefined && change >= 0;

  return (
    <Card className={cn('p-6', className)}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-fg-muted uppercase tracking-wide">{title}</p>
          <p className="text-3xl font-serif mt-2">{formattedValue}</p>
          {change !== undefined && (
            <div className={cn(
              'flex items-center gap-1 text-sm mt-2',
              isPositive ? 'text-success' : 'text-error'
            )}>
              {isPositive ? (
                <TrendingUp className="h-4 w-4" />
              ) : (
                <TrendingDown className="h-4 w-4" />
              )}
              <span>
                {isPositive ? '+' : ''}{change.toFixed(1)}%
                {changeLabel && <span className="text-fg-muted ml-1">{changeLabel}</span>}
              </span>
            </div>
          )}
        </div>
        {icon && (
          <div className="p-2 bg-bg-subtle rounded-sm text-fg-muted">
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
