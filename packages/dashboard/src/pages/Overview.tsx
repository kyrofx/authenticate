import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Users, CircleCheck, CircleX, UserCheck, Activity } from 'lucide-react';
import {
  StatCard,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  PageHeader,
  Skeleton,
  EmptyState,
  ErrorState,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { chartTooltipProps, chartAxisTick, usePrefersReducedMotion } from '@/lib/chart';

export function OverviewPage() {
  const now = Math.floor(Date.now() / 1000);
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60;

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    queryFn: () => api.admin.analytics.overview({ startDate: thirtyDaysAgo, endDate: now }),
  });
  const overview = overviewQuery.data;

  const loginsQuery = useQuery({
    queryKey: ['analytics', 'logins-over-time'],
    queryFn: () => api.admin.analytics.loginsOverTime({
      startDate: thirtyDaysAgo,
      endDate: now,
      interval: 'day',
    }),
  });
  const loginsOverTime = loginsQuery.data;

  const recentQuery = useQuery({
    queryKey: ['analytics', 'recent-logins'],
    queryFn: () => api.admin.analytics.recentLogins({ limit: 10 }),
  });
  const recentLogins = recentQuery.data;

  const chartData = loginsOverTime?.map((item) => ({
    date: new Date(item.timestamp * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    }),
    successful: item.successful,
    failed: item.failed,
  })) || [];

  const statsLoading = overviewQuery.isLoading;
  const animate = !usePrefersReducedMotion();

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="Sign-in activity across all applications in the last 30 days." />

      {overviewQuery.isError ? (
        <Card>
          <ErrorState
            title="Sign-in totals did not load"
            onRetry={() => overviewQuery.refetch()}
            isRetrying={overviewQuery.isFetching}
            className="py-8"
          />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard
            title="Sign-ins"
            value={overview?.totalLogins || 0}
            icon={<Users />}
            isLoading={statsLoading}
          />
          <StatCard
            title="Successful"
            value={overview?.successfulLogins || 0}
            icon={<CircleCheck />}
            isLoading={statsLoading}
          />
          <StatCard
            title="Failed"
            value={overview?.failedLogins || 0}
            icon={<CircleX />}
            isLoading={statsLoading}
          />
          <StatCard
            title="Unique users"
            value={overview?.uniqueUsers || 0}
            icon={<UserCheck />}
            isLoading={statsLoading}
          />
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Sign-ins per day</CardTitle>
            <CardDescription>Successful and failed attempts.</CardDescription>
          </div>
          <Link
            to="/dashboard/analytics"
            className="text-xs font-medium text-fg-muted underline underline-offset-4 decoration-border-strong hover:text-fg hover:decoration-fg"
          >
            Open analytics
          </Link>
        </CardHeader>
        <CardContent>
          {loginsQuery.isLoading ? (
            <Skeleton className="h-64 w-full sm:h-72" />
          ) : loginsQuery.isError ? (
            <ErrorState
              title="The chart did not load"
              onRetry={() => loginsQuery.refetch()}
              isRetrying={loginsQuery.isFetching}
            />
          ) : chartData.length === 0 ? (
            <EmptyState
              icon={<Activity />}
              title="No sign-ins yet"
              description="Activity appears here once someone signs in through one of your clients."
            />
          ) : (
            <div className="h-64 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tick={chartAxisTick} tickLine={false} minTickGap={24} />
                  <YAxis tick={chartAxisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip {...chartTooltipProps} />
                  <Legend iconType="plainline" />
                  <Line
                    type="monotone"
                    dataKey="successful"
                    stroke="var(--success)"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={animate}
                    name="Successful"
                  />
                  <Line
                    type="monotone"
                    dataKey="failed"
                    stroke="var(--error)"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    isAnimationActive={animate}
                    name="Failed"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Recent sign-ins</CardTitle>
            <CardDescription>The ten most recent attempts.</CardDescription>
          </div>
          <Link
            to="/dashboard/audit-logs"
            className="text-xs font-medium text-fg-muted underline underline-offset-4 decoration-border-strong hover:text-fg hover:decoration-fg"
          >
            Open audit logs
          </Link>
        </CardHeader>
        <CardContent className="pt-2 sm:pt-2">
          {recentQuery.isLoading ? (
            <ul className="divide-y divide-border-muted" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 py-3">
                  <Skeleton className="h-4 w-4 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-56 max-w-full" />
                  </div>
                </li>
              ))}
            </ul>
          ) : recentQuery.isError ? (
            <ErrorState
              title="Recent sign-ins did not load"
              onRetry={() => recentQuery.refetch()}
              isRetrying={recentQuery.isFetching}
            />
          ) : !recentLogins || recentLogins.length === 0 ? (
            <EmptyState
              icon={<Activity />}
              title="No sign-ins yet"
              description="Attempts are listed here as they happen."
            />
          ) : (
            <ul className="divide-y divide-border-muted">
              {recentLogins.map((login) => (
                <li key={login.id} className="flex items-start gap-3 py-3">
                  {login.success ? (
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-error" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fg">
                      {login.success ? 'Successful login' : `Failed: ${login.failure_reason || 'unknown'}`}
                    </p>
                    <p className="mt-0.5 break-words text-xs text-fg-muted">
                      <span className="font-mono">{login.ip_address}</span>
                      <span className="text-fg-subtle"> from </span>
                      {login.browser} on {login.os}
                    </p>
                  </div>
                  <time className="tabular shrink-0 pt-0.5 text-xs text-fg-subtle">
                    {formatDateTime(login.created_at)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
