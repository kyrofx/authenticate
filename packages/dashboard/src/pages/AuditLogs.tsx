import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Filter } from 'lucide-react';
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
  Badge,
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

  const { data, isLoading } = useQuery({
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
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">Audit Logs</h1>
        <p className="text-fg-muted mt-1">Security and activity history</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-sm">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-subtle" />
              <Input
                type="text"
                placeholder="Filter by action (e.g., user.login)"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(0);
                }}
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>IP Address</TableHead>
                <TableHead>Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-fg-muted">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-fg-muted">
                    No audit logs found
                  </TableCell>
                </TableRow>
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
                        <span className="font-mono text-xs">{log.user_id.slice(0, 8)}...</span>
                      ) : (
                        <span className="text-fg-subtle">Anonymous</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {log.resource_type && log.resource_id ? (
                        <span className="text-sm">
                          <span className="text-fg-muted">{log.resource_type}:</span>{' '}
                          <span className="font-mono text-xs">{log.resource_id.slice(0, 8)}...</span>
                        </span>
                      ) : (
                        <span className="text-fg-subtle">-</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">
                      {log.ip_address || '-'}
                    </TableCell>
                    <TableCell className="text-fg-muted text-sm">
                      {formatDateTime(log.created_at)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border">
              <p className="text-sm text-fg-muted">
                Page {page + 1} of {totalPages} ({total} total)
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
