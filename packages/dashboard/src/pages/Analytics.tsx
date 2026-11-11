import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  EmptyState,
  ErrorState,
  PageHeader,
  SegmentedControl,
  Skeleton,
} from '@/components/ui';
import { api } from '@/lib/api';
import { CHART_SERIES, chartAxisTick, chartTooltipProps, usePrefersReducedMotion } from '@/lib/chart';

export function AnalyticsPage() {
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const animate = !usePrefersReducedMotion();

  const now = Math.floor(Date.now() / 1000);
  const ranges = {
    '7d': now - 7 * 24 * 60 * 60,
    '30d': now - 30 * 24 * 60 * 60,
    '90d': now - 90 * 24 * 60 * 60,
  };
  const startDate = ranges[range];

  const loginsQuery = useQuery({
    queryKey: ['analytics', 'logins-over-time', range],
    queryFn: () =>
      api.admin.analytics.loginsOverTime({
        startDate,
        endDate: now,
        interval: range === '7d' ? 'hour' : 'day',
      }),
  });

  const countryQuery = useQuery({
    queryKey: ['analytics', 'logins-by-country', range],
    queryFn: () =>
      api.admin.analytics.loginsByCountry({ startDate, endDate: now, limit: 10 }),
  });

  const deviceQuery = useQuery({
    queryKey: ['analytics', 'logins-by-device', range],
    queryFn: () => api.admin.analytics.loginsByDevice({ startDate, endDate: now }),
  });

  const browserQuery = useQuery({
    queryKey: ['analytics', 'logins-by-browser', range],
    queryFn: () =>
      api.admin.analytics.loginsByBrowser({ startDate, endDate: now, limit: 5 }),
  });

  const loginsOverTime = loginsQuery.data;
  const byCountry = countryQuery.data;
  const byDevice = deviceQuery.data;
  const byBrowser = browserQuery.data;

  const chartData = loginsOverTime?.map((item) => ({
    date:
      range === '7d'
        ? new Date(item.timestamp * 1000).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
          })
        : new Date(item.timestamp * 1000).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
    successful: item.successful,
    failed: item.failed,
    total: item.successful + item.failed,
  })) || [];

  const deviceData = byDevice?.map((item) => ({
    name: item.device_type.charAt(0).toUpperCase() + item.device_type.slice(1),
    value: item.count,
  })) || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Login activity and user insights"
        actions={
          <SegmentedControl
            label="Time range"
            value={range}
            onChange={setRange}
            options={[
              { id: '7d', label: '7 days' },
              { id: '30d', label: '30 days' },
              { id: '90d', label: '90 days' },
            ]}
          />
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Login activity over time</CardTitle>
          <CardDescription>{range === '7d' ? 'Per hour' : 'Per day'}, successful and failed.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartFrame query={loginsQuery} isEmpty={chartData.length === 0} height="h-64 sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" tick={chartAxisTick} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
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
          </ChartFrame>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Logins by country</CardTitle>
            <CardDescription>Top 10.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartFrame query={countryQuery} isEmpty={!byCountry || byCountry.length === 0} height="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCountry} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid horizontal={false} />
                  <XAxis type="number" tick={chartAxisTick} tickLine={false} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="country"
                    tick={chartAxisTick}
                    tickLine={false}
                    axisLine={false}
                    width={96}
                  />
                  <Tooltip {...chartTooltipProps} />
                  <Bar dataKey="count" name="Logins" fill="var(--chart-1)" radius={[0, 3, 3, 0]} maxBarSize={22} isAnimationActive={animate} />
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Logins by device</CardTitle>
            <CardDescription>Share of each device type.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartFrame query={deviceQuery} isEmpty={deviceData.length === 0} height="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deviceData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={96}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="var(--bg-surface)"
                    strokeWidth={2}
                    isAnimationActive={animate}
                  >
                    {deviceData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={CHART_SERIES[index % CHART_SERIES.length]} />
                    ))}
                  </Pie>
                  <Tooltip {...chartTooltipProps} />
                  <Legend iconType="circle" iconSize={8} />
                </PieChart>
              </ResponsiveContainer>
            </ChartFrame>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Top browsers</CardTitle>
            <CardDescription>Top 5.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartFrame query={browserQuery} isEmpty={!byBrowser || byBrowser.length === 0} height="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byBrowser} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="browser" tick={chartAxisTick} tickLine={false} />
                  <YAxis tick={chartAxisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip {...chartTooltipProps} />
                  <Bar dataKey="count" name="Logins" fill="var(--chart-1)" radius={[3, 3, 0, 0]} maxBarSize={56} isAnimationActive={animate} />
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Loading, error and empty handling shared by every chart on this page. */
function ChartFrame({
  query,
  isEmpty,
  height,
  children,
}: {
  query: { isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => unknown };
  isEmpty: boolean;
  height: string;
  children: React.ReactNode;
}) {
  if (query.isLoading) return <Skeleton className={`w-full ${height}`} />;
  if (query.isError) {
    return (
      <div className={`flex items-center justify-center ${height}`}>
        <ErrorState title="This chart did not load" onRetry={() => query.refetch()} isRetrying={query.isFetching} />
      </div>
    );
  }
  if (isEmpty) {
    return (
      <div className={`flex items-center justify-center ${height}`}>
        <EmptyState
          icon={<BarChart3 />}
          title="No logins in this range"
          description="Pick a longer range, or check back after people sign in."
        />
      </div>
    );
  }
  return <div className={height}>{children}</div>;
}
