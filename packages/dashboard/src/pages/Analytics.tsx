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
import { Card, CardHeader, CardTitle, CardContent, Button } from '@/components/ui';
import { api } from '@/lib/api';

const COLORS = ['#f97316', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];

export function AnalyticsPage() {
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');

  const now = Math.floor(Date.now() / 1000);
  const ranges = {
    '7d': now - 7 * 24 * 60 * 60,
    '30d': now - 30 * 24 * 60 * 60,
    '90d': now - 90 * 24 * 60 * 60,
  };
  const startDate = ranges[range];

  const { data: loginsOverTime } = useQuery({
    queryKey: ['analytics', 'logins-over-time', range],
    queryFn: () =>
      api.admin.analytics.loginsOverTime({
        startDate,
        endDate: now,
        interval: range === '7d' ? 'hour' : 'day',
      }),
  });

  const { data: byCountry } = useQuery({
    queryKey: ['analytics', 'logins-by-country', range],
    queryFn: () =>
      api.admin.analytics.loginsByCountry({ startDate, endDate: now, limit: 10 }),
  });

  const { data: byDevice } = useQuery({
    queryKey: ['analytics', 'logins-by-device', range],
    queryFn: () => api.admin.analytics.loginsByDevice({ startDate, endDate: now }),
  });

  const { data: byBrowser } = useQuery({
    queryKey: ['analytics', 'logins-by-browser', range],
    queryFn: () =>
      api.admin.analytics.loginsByBrowser({ startDate, endDate: now, limit: 5 }),
  });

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
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-serif">Analytics</h1>
          <p className="text-fg-muted mt-1">Login activity and user insights</p>
        </div>
        <div className="flex gap-2">
          {(['7d', '30d', '90d'] as const).map((r) => (
            <Button
              key={r}
              variant={range === r ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setRange(r)}
            >
              {r === '7d' ? '7 Days' : r === '30d' ? '30 Days' : '90 Days'}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Login Activity Over Time</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: 'var(--fg-muted)', fontSize: 12 }}
                  interval="preserveStartEnd"
                />
                <YAxis tick={{ fill: 'var(--fg-muted)', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-default)',
                    borderRadius: '4px',
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="successful"
                  stroke="var(--success)"
                  strokeWidth={2}
                  dot={false}
                  name="Successful"
                />
                <Line
                  type="monotone"
                  dataKey="failed"
                  stroke="var(--error)"
                  strokeWidth={2}
                  dot={false}
                  name="Failed"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Logins by Country</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCountry} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" tick={{ fill: 'var(--fg-muted)', fontSize: 12 }} />
                  <YAxis
                    type="category"
                    dataKey="country"
                    tick={{ fill: 'var(--fg-muted)', fontSize: 12 }}
                    width={100}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-default)',
                      borderRadius: '4px',
                    }}
                  />
                  <Bar dataKey="count" fill="var(--accent)" radius={[0, 2, 2, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Logins by Device</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deviceData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {deviceData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-default)',
                      borderRadius: '4px',
                    }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Top Browsers</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byBrowser}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="browser"
                    tick={{ fill: 'var(--fg-muted)', fontSize: 12 }}
                  />
                  <YAxis tick={{ fill: 'var(--fg-muted)', fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-default)',
                      borderRadius: '4px',
                    }}
                  />
                  <Bar dataKey="count" fill="var(--accent)" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
