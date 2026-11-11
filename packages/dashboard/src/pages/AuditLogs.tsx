import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Filter, ScrollText } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardContent,
  Input,
  Button,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableSkeleton,
  TableMessage,
  Pagination,
  Badge,
  EmptyState,
  ErrorState,
  PageHeader,
  Spinner,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

const ACTION_VARIANTS: Record<string, 'default' | 'success' | 'warning' | 'error' | 'muted'> = {
  login: 'success',
  login_failed: 'error',
  logout: 'muted',
  register: 'default',
  password_reset: 'warning',
  totp_enable: 'success',
  totp_disable: 'warning',
  lockout: 'error',
  user_create: 'default',
  user_update: 'muted',
  user_delete: 'error',
  client_create: 'default',
  client_update: 'muted',
  client_delete: 'error',
  authorize: 'success',
};

export function AuditLogsPage() {
  const [page, setPage] = useState(0);
  const [actionFilter, setActionFilter] = useState('');

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['audit-logs', page, actionFilter],
    queryFn: () =>
      api.admin.auditLogs.list({
        limit: 50,
        offset: page * 50,
        action: actionFilter || undefined,
      }),
  });

  const logs = data?.logs || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 50);

  const getActionVariant = (action: string): 'default' | 'success' | 'warning' | 'error' | 'muted' => {
    const key = action.split('.').pop() || action;
    return ACTION_VARIANTS[key] || 'muted';
  };

  const formatAction = (action: string): string => {
    return action
      .split('.')
      .map((part) =>
        part
          .split('_')
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ')
      )
      .join(' > ');
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Audit logs" description="Security and activity history" />

      <Card>
        <CardHeader className="flex flex-wrap items-end justify-between gap-3">
          <Input
            type="search"
            label="Filter by action"
            hideLabel
            leftIcon={<Filter />}
            placeholder="Filter by action (e.g., user.login)"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(0);
            }}
            wrapperClassName="w-full sm:max-w-sm"
            autoCapitalize="none"
            spellCheck={false}
          />
          <p className="tabular text-xs text-fg-subtle" aria-live="polite">
            {isLoading ? 'Loading entries' : `${total} ${total === 1 ? 'entry' : 'entries'}`}
            {isFetching && !isLoading && <Spinner className="ml-2 h-3 w-3" label="Refreshing" />}
          </p>
        </CardHeader>
        <CardContent className="px-0 pb-0 sm:px-0 sm:pb-0">
          <Table className="min-w-[44rem]">
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>IP address</TableHead>
                <TableHead>Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableSkeleton columns={5} rows={8} />
              ) : isError ? (
                <TableMessage columns={5}>
                  <ErrorState title="Audit logs did not load" onRetry={() => refetch()} isRetrying={isFetching} />
                </TableMessage>
              ) : logs.length === 0 ? (
                <TableMessage columns={5}>
                  <EmptyState
                    icon={<ScrollText />}
                    title={actionFilter ? 'No entries match this filter' : 'No audit logs yet'}
                    description={
                      actionFilter
                        ? 'Actions are matched as written, for example user.login or client.update.'
                        : 'Sign-ins, account changes and admin actions are recorded here as they happen.'
                    }
                    action={
                      actionFilter ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActionFilter('');
                            setPage(0);
                          }}
                        >
                          Clear filter
                        </Button>
                      ) : undefined
                    }
                  />
                </TableMessage>
              ) : (
                logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>
                      <Badge variant={getActionVariant(log.action)}>
                        {formatAction(log.action)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-fg-muted">
                      {log.user_id ? (
                        <span className="font-mono text-xs" title={log.user_id}>{log.user_id.slice(0, 8)}...</span>
                      ) : (
                        <span className="text-fg-subtle">Anonymous</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {log.resource_type && log.resource_id ? (
                        <span className="text-sm">
                          <span className="text-fg-muted">{log.resource_type}:</span>{' '}
                          <span className="font-mono text-xs" title={log.resource_id}>{log.resource_id.slice(0, 8)}...</span>
                        </span>
                      ) : (
                        <span className="text-fg-subtle" aria-label="None">-</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">
                      {log.ip_address || <span aria-label="Unknown">-</span>}
                    </TableCell>
                    <TableCell className="tabular whitespace-nowrap text-fg-muted">
                      {formatDateTime(log.created_at)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <Pagination page={page} totalPages={totalPages} total={total} noun="total" onPageChange={setPage} />
        </CardContent>
      </Card>
    </div>
  );
}
