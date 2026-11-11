import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Panel,
  PanelHead,
  PanelTitle,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableSkeleton,
  TableMessage,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime, getErrorMessage } from '@/lib/utils';

export function SessionsPage() {
  const queryClient = useQueryClient();
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  const { data: sessions, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api.auth.sessions(),
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) => api.auth.revokeSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast.success('Session revoked.', { description: 'That device is signed out.' });
    },
    onError: (err) => toast.error('The session was not revoked.', { description: getErrorMessage(err, 'Try again.') }),
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => api.auth.revokeAllOtherSessions(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      setConfirmRevokeAll(false);
      toast.success('Other sessions revoked.', { description: 'Only this device is still signed in.' });
    },
    onError: (err) => {
      setConfirmRevokeAll(false);
      toast.error('The other sessions were not revoked.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const otherSessionCount = sessions?.filter((s) => !s.isCurrent).length || 0;
  const sessionWord = otherSessionCount === 1 ? 'session' : 'sessions';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sessions"
        actions={
          otherSessionCount > 0 && (
            <Button variant="danger" onClick={() => setConfirmRevokeAll(true)}>
              Sign out {otherSessionCount} other {sessionWord}
            </Button>
          )
        }
      />

      <Panel aria-busy={isLoading || undefined}>
        <PanelHead>
          <PanelTitle>Active sessions</PanelTitle>
          {sessions && <span className="type-data text-text-muted">{sessions.length} active</span>}
        </PanelHead>
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead>Device</TableHead>
              <TableHead>IP address</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead actions>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableSkeleton columns={4} rows={3} />
            ) : isError ? (
              <TableMessage columns={4}>
                <ErrorState
                  message="Sessions could not be loaded. The server did not respond."
                  onRetry={() => refetch()}
                  isRetrying={isFetching}
                />
              </TableMessage>
            ) : !sessions || sessions.length === 0 ? (
              <TableMessage columns={4}>
                <EmptyState message="No active sessions." />
              </TableMessage>
            ) : (
              sessions.map((session) => {
                const revoking = revokeSessionMutation.isPending && revokeSessionMutation.variables === session.id;
                return (
                  <TableRow key={session.id}>
                    <TableCell className="max-w-[360px]">
                      <span className="flex items-center gap-2">
                        <span className="truncate" title={session.userAgent || undefined}>
                          {session.userAgent || 'Unknown device'}
                        </span>
                        {session.isCurrent && <Badge>This device</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="type-data">{session.ipAddress || 'Unknown'}</TableCell>
                    <TableCell className="type-data text-text-muted">{formatDateTime(session.lastUsedAt)}</TableCell>
                    <TableCell actions>
                      {!session.isCurrent && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => revokeSessionMutation.mutate(session.id)}
                          isLoading={revoking}
                          loadingLabel="Revoking"
                          disabled={revokeSessionMutation.isPending && !revoking}
                          aria-label={`Revoke session from ${session.ipAddress || 'unknown address'}`}
                        >
                          Revoke session
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Panel>

      <ConfirmDialog
        isOpen={confirmRevokeAll}
        onClose={() => setConfirmRevokeAll(false)}
        onConfirm={() => revokeAllMutation.mutate()}
        title={`Sign out ${otherSessionCount} other ${sessionWord}`}
        description="Those devices will need to sign in again. This device stays signed in."
        confirmLabel={`Sign out ${otherSessionCount} ${sessionWord}`}
        confirmingLabel="Signing out"
        tone="danger"
        isLoading={revokeAllMutation.isPending}
      />
    </div>
  );
}
