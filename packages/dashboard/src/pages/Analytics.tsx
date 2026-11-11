import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  Panel,
  PanelHead,
  PanelTitle,
  PanelBody,
  ChartFrame,
  ChartLegend,
  RankedBars,
  EmptyState,
  ErrorState,
  PageHeader,
  Select,
  Skeleton,
  type RankedItem,
} from '@/components/ui';
import { api } from '@/lib/api';
import { chartAxisTick, chartTooltipProps, seriesFirst, seriesSecond } from '@/lib/chart';

const RANGE_LABELS = { '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days' } as const;

export function AnalyticsPage() {
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');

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

  const rangeLabel = RANGE_LABELS[range].toLowerCase();

  const countryItems: RankedItem[] = (byCountry || []).map((item) => ({ label: item.country, value: item.count }));
  const deviceItems: RankedItem[] = deviceData
    .map((item) => ({ label: item.name, value: item.value }))
    .sort((x, y) => y.value - x.value);
  const browserItems: RankedItem[] = (byBrowser || []).map((item) => ({ label: item.browser, value: item.count }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        actions={
          <Select
            label="Time range"
            hideLabel
            value={range}
            onChange={(e) => setRange(e.target.value as typeof range)}
            wrapperClassName="w-[160px] max-sm:w-full"
          >
            {(Object.keys(RANGE_LABELS) as Array<keyof typeof RANGE_LABELS>).map((id) => (
              <option key={id} value={id}>
                {RANGE_LABELS[id]}
              </option>
            ))}
          </Select>
        }
      />

      <Panel aria-busy={loginsQuery.isLoading || undefined}>
        <PanelHead>
          <PanelTitle>{range === '7d' ? 'Sign-ins per hour' : 'Sign-ins per day'}</PanelTitle>
          <ChartLegend first="Successful" second="Failed" />
        </PanelHead>
        <PanelBody>
          <DataRegion query={loginsQuery} isEmpty={chartData.length === 0} what="Sign-ins over time" range={rangeLabel}>
            <ChartFrame>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartData}
                  margin={{ top: 8, right: 24, bottom: 0, left: -16 }}
                  accessibilityLayer
                  title={`Successful and failed sign-ins, ${rangeLabel}`}
                >
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tick={chartAxisTick} tickLine={false} interval="preserveStartEnd" minTickGap={32} />
                  <YAxis tick={chartAxisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip {...chartTooltipProps} />
                  <Line type="monotone" dataKey="successful" name="Successful" {...seriesFirst} />
                  <Line type="monotone" dataKey="failed" name="Failed" {...seriesSecond} />
                </LineChart>
              </ResponsiveContainer>
            </ChartFrame>
          </DataRegion>
        </PanelBody>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel aria-busy={countryQuery.isLoading || undefined}>
          <PanelHead>
            <PanelTitle>Sign-ins by country</PanelTitle>
            <span className="type-label">Top 10</span>
          </PanelHead>
          <PanelBody>
            <DataRegion query={countryQuery} isEmpty={countryItems.length === 0} what="Sign-ins by country" range={rangeLabel}>
              <RankedBars items={countryItems} unit="sign-ins" />
            </DataRegion>
          </PanelBody>
        </Panel>

        <Panel aria-busy={deviceQuery.isLoading || undefined}>
          <PanelHead>
            <PanelTitle>Sign-ins by device</PanelTitle>
          </PanelHead>
          <PanelBody>
            <DataRegion query={deviceQuery} isEmpty={deviceItems.length === 0} what="Sign-ins by device" range={rangeLabel}>
              <RankedBars items={deviceItems} unit="sign-ins" />
            </DataRegion>
          </PanelBody>
        </Panel>

        <Panel className="lg:col-span-2" aria-busy={browserQuery.isLoading || undefined}>
          <PanelHead>
            <PanelTitle>Sign-ins by browser</PanelTitle>
            <span className="type-label">Top 5</span>
          </PanelHead>
          <PanelBody>
            <DataRegion query={browserQuery} isEmpty={browserItems.length === 0} what="Sign-ins by browser" range={rangeLabel}>
              <RankedBars items={browserItems} unit="sign-ins" />
            </DataRegion>
          </PanelBody>
        </Panel>
      </div>
    </div>
  );
}

/** Loading, failed and empty handling shared by every region on this page. */
function DataRegion({
  query,
  isEmpty,
  what,
  range,
  children,
}: {
  query: { isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => unknown };
  isEmpty: boolean;
  what: string;
  range: string;
  children: React.ReactNode;
}) {
  if (query.isLoading) {
    return (
      <div className="grid gap-4">
        <Skeleton className="w-3/4" />
        <Skeleton className="w-1/2" />
        <Skeleton className="w-3/4" />
        <Skeleton className="w-1/4" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        message={`${what} could not be loaded. The server did not respond.`}
        onRetry={() => query.refetch()}
        isRetrying={query.isFetching}
      />
    );
  }
  if (isEmpty) return <EmptyState message={`No sign-ins in the ${range}.`} />;
  return <>{children}</>;
}
