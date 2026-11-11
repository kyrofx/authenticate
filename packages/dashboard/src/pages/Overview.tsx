import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CircleCheck, CircleX } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  Stats,
  Stat,
  Panel,
  PanelHead,
  PanelTitle,
  PanelBody,
  PageHeader,
  ChartFrame,
  ChartLegend,
  Skeleton,
  EmptyState,
  ErrorState,
  Status,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableSkeleton,
  TableMessage,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/utils';
import { chartTooltipProps, chartAxisTick, seriesFirst, seriesSecond } from '@/lib/chart';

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
  const total = overview?.totalLogins || 0;
  const rate = (part: number) => (total > 0 ? `${((part / total) * 100).toFixed(1)}% of sign-ins` : 'No sign-ins');

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" />

      {overviewQuery.isError ? (
        <Panel>
          <ErrorState
            message="Sign-in totals could not be loaded. The server did not respond."
            onRetry={() => overviewQuery.refetch()}
            isRetrying={overviewQuery.isFetching}
          />
        </Panel>
      ) : (
        <Stats aria-busy={statsLoading || undefined}>
          <Stat
            label="Sign-ins"
            value={formatNumber(total)}
            context="Last 30 d"
            isLoading={statsLoading}
          />
          <Stat
            label="Successful"
            value={formatNumber(overview?.successfulLogins || 0)}
            context={rate(overview?.successfulLogins || 0)}
            isLoading={statsLoading}
          />
          <Stat
            label="Failed"
            value={formatNumber(overview?.failedLogins || 0)}
            context={rate(overview?.failedLogins || 0)}
            isLoading={statsLoading}
          />
          <Stat
            label="Unique users"
            value={formatNumber(overview?.uniqueUsers || 0)}
            context="Last 30 d"
            isLoading={statsLoading}
          />
        </Stats>
      )}

      <Panel aria-busy={loginsQuery.isLoading || undefined}>
        <PanelHead>
          <PanelTitle>Sign-ins per day</PanelTitle>
          <ChartLegend first="Successful" second="Failed" />
        </PanelHead>
        <PanelBody>
          {loginsQuery.isLoading ? (
            <Skeleton className="h-[240px]" />
          ) : loginsQuery.isError ? (
            <ErrorState
              message="Sign-ins per day could not be loaded. The server did not respond."
              onRetry={() => loginsQuery.refetch()}
              isRetrying={loginsQuery.isFetching}
            />
          ) : chartData.length === 0 ? (
            <EmptyState message="No sign-ins in the last 30 days." />
          ) : (
            <ChartFrame>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartData}
                  margin={{ top: 8, right: 24, bottom: 0, left: -16 }}
                  accessibilityLayer
                  title="Successful and failed sign-ins per day, last 30 days"
                >
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tick={chartAxisTick} tickLine={false} minTickGap={32} />
                  <YAxis tick={chartAxisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip {...chartTooltipProps} />
                  <Line type="monotone" dataKey="successful" name="Successful" {...seriesFirst} />
                  <Line type="monotone" dataKey="failed" name="Failed" {...seriesSecond} />
                </LineChart>
              </ResponsiveContainer>
            </ChartFrame>
          )}
        </PanelBody>
      </Panel>

      <Panel aria-busy={recentQuery.isLoading || undefined}>
        <PanelHead>
          <PanelTitle>Recent sign-ins</PanelTitle>
          <Link to="/dashboard/audit-logs" className="type-link text-small">
            View audit logs
          </Link>
        </PanelHead>
        <Table className="min-w-[640px]">
          <TableHeader>
            <TableRow>
              <TableHead>Result</TableHead>
              <TableHead>IP address</TableHead>
              <TableHead>Browser</TableHead>
              <TableHead>Time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentQuery.isLoading ? (
              <TableSkeleton columns={4} />
            ) : recentQuery.isError ? (
              <TableMessage columns={4}>
                <ErrorState
                  message="Recent sign-ins could not be loaded. The server did not respond."
                  onRetry={() => recentQuery.refetch()}
                  isRetrying={recentQuery.isFetching}
                />
              </TableMessage>
            ) : !recentLogins || recentLogins.length === 0 ? (
              <TableMessage columns={4}>
                <EmptyState message="No sign-ins yet." />
              </TableMessage>
            ) : (
              recentLogins.map((login) => (
                <TableRow key={login.id}>
                  <TableCell>
                    {login.success ? (
                      <Status tone="success" icon={<CircleCheck />}>Successful login</Status>
                    ) : (
                      <Status tone="danger" icon={<CircleX />}>Failed: {login.failure_reason || 'unknown'}</Status>
                    )}
                  </TableCell>
                  <TableCell className="type-data">{login.ip_address}</TableCell>
                  <TableCell className="text-text-muted">
                    {login.browser} on {login.os}
                  </TableCell>
                  <TableCell className="type-data text-text-muted">{formatDateTime(login.created_at)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}
