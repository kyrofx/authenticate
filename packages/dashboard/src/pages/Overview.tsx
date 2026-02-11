import { useQuery } from '@tanstack/react-query';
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
import { Users, CheckCircle, XCircle, UserCheck } from 'lucide-react';
import { StatCard, Card, CardHeader, CardTitle, CardContent } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function OverviewPage() {
  const now = Math.floor(Date.now() / 1000);
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60;

  const { data: overview } = useQuery({
    queryKey: ['analytics', 'overview'],
    queryFn: () => api.admin.analytics.overview({ startDate: thirtyDaysAgo, endDate: now }),
  });

  const { data: loginsOverTime } = useQuery({
    queryKey: ['analytics', 'logins-over-time'],
    queryFn: () => api.admin.analytics.loginsOverTime({
      startDate: thirtyDaysAgo,
      endDate: now,
      interval: 'day',
    }),
  });

  const { data: recentLogins } = useQuery({
    queryKey: ['analytics', 'recent-logins'],
    queryFn: () => api.admin.analytics.recentLogins({ limit: 10 }),
  });

  const chartData = loginsOverTime?.map((item) => ({
    date: new Date(item.timestamp * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    }),
    successful: item.successful,
    failed: item.failed,
  })) || [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">Overview</h1>
        <p className="text-fg-muted mt-1">Last 30 days activity summary</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Logins"
          value={overview?.totalLogins || 0}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          title="Successful"
          value={overview?.successfulLogins || 0}
          icon={<CheckCircle className="h-5 w-5" />}
        />
        <StatCard
          title="Failed"
          value={overview?.failedLogins || 0}
          icon={<XCircle className="h-5 w-5" />}
        />
        <StatCard
          title="Unique Users"
          value={overview?.uniqueUsers || 0}
          icon={<UserCheck className="h-5 w-5" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Login Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: 'var(--fg-muted)', fontSize: 12 }}
                />
                <YAxis tick={{ fill: 'var(--fg-muted)', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-default)',
                    borderRadius: '4px',
                  }}
                  labelStyle={{ color: 'var(--fg-default)' }}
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

      <Card>
        <CardHeader>
          <CardTitle>Recent Login Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {recentLogins?.map((login) => (
              <div
                key={login.id}
                className="flex items-center justify-between py-2 border-b border-border-muted last:border-0"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-2 h-2 rounded-full ${
                      login.success ? 'bg-success' : 'bg-error'
                    }`}
                  />
                  <div>
                    <p className="text-sm">
                      {login.success ? 'Successful login' : `Failed: ${login.failure_reason || 'unknown'}`}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {login.ip_address} - {login.browser} on {login.os}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-fg-subtle">
                  {formatDateTime(login.created_at)}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
