import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Filter } from 'lucide-react';
import {
  Panel,
  PanelHead,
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
  Status,
  EmptyState,
  ErrorState,
  PageHeader,
  type StatusTone,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

// Only actions that are an outcome carry a status colour; the rest are plain text.
const ACTION_TONES: Record<string, StatusTone> = {
  login: 'success',
  login_failed: 'danger',
  password_reset: 'warning',
  totp_enable: 'success',
  totp_disable: 'warning',
  lockout: 'danger',
  user_delete: 'danger',
  client_delete: 'danger',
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

  const getActionTone = (action: string): StatusTone | null => {
    const key = action.split('.').pop() || action;
    return ACTION_TONES[key] || null;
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
      <PageHeader title="Audit logs" />

      <Panel aria-busy={isLoading || isFetching || undefined}>
        <PanelHead>
          <Input
            type="search"
            label="Filter by action"
            hideLabel
            controlSize="sm"
            leftIcon={<Filter />}
            placeholder="Filter by action (e.g., user.login)"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(0);
            }}
            wrapperClassName="w-full sm:w-[320px]"
            autoCapitalize="none"
            spellCheck={false}
          />
          <span className="type-data text-text-muted" aria-live="polite">
            {isLoading ? 'Loading' : `${total.toLocaleString('en-US')} ${total === 1 ? 'entry' : 'entries'}`}
          </span>
        </PanelHead>
        <Table className="min-w-[720px]">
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
                <ErrorState
                  message="Audit logs could not be loaded. The server did not respond."
                  onRetry={() => refetch()}
                  isRetrying={isFetching}
                />
              </TableMessage>
            ) : logs.length === 0 ? (
              <TableMessage columns={5}>
                <EmptyState
                  message={actionFilter ? `No entries match "${actionFilter}".` : 'No audit log entries.'}
                  action={
                    actionFilter ? (
                      <Button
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
                    <ActionLabel tone={getActionTone(log.action)}>{formatAction(log.action)}</ActionLabel>
                  </TableCell>
                  <TableCell className="type-data">
                    {log.user_id ? (
                      <span title={log.user_id}>{log.user_id.slice(0, 8)}...</span>
                    ) : (
                      <span className="font-sans text-text-muted">Anonymous</span>
                    )}
                  </TableCell>
                  <TableCell className="type-data">
                    {log.resource_type && log.resource_id ? (
                      <span title={log.resource_id}>
                        <span className="text-text-muted">{log.resource_type}:</span> {log.resource_id.slice(0, 8)}...
                      </span>
                    ) : (
                      <span className="text-text-subtle" aria-label="None">-</span>
                    )}
                  </TableCell>
                  <TableCell className="type-data text-text-muted">
                    {log.ip_address || <span aria-label="Unknown">-</span>}
                  </TableCell>
                  <TableCell className="type-data text-text-muted">{formatDateTime(log.created_at)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        <Pagination page={page} pageSize={50} total={total} onPageChange={setPage} />
      </Panel>
    </div>
  );
}

/** A plain word for routine actions; a status only where the action is one (succeeded, failed, needs a look). */
function ActionLabel({ tone, children }: { tone: StatusTone | null; children: React.ReactNode }) {
  if (!tone) return <span>{children}</span>;
  return <Status tone={tone}>{children}</Status>;
}
