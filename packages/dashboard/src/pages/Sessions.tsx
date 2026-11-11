import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone, LogOut } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  ConfirmDialog,
  ErrorState,
  PageHeader,
  Skeleton,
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
      toast.success('Session revoked', { description: 'That device has been signed out.' });
    },
    onError: (err) => toast.error('Could not revoke the session', { description: getErrorMessage(err, 'Try again.') }),
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => api.auth.revokeAllOtherSessions(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      setConfirmRevokeAll(false);
      toast.success('Other sessions revoked', { description: 'Only this device is still signed in.' });
    },
    onError: (err) => {
      setConfirmRevokeAll(false);
      toast.error('Could not revoke the other sessions', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const otherSessionCount = sessions?.filter((s) => !s.isCurrent).length || 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Sessions" description="Devices and browsers that are signed in to your account." />

      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Active sessions</CardTitle>
            <CardDescription>
              {isLoading
                ? 'Checking where you are signed in.'
                : sessions?.length === 1
                  ? 'You have 1 active session'
                  : `You have ${sessions?.length || 0} active sessions`}
            </CardDescription>
          </div>
          {otherSessionCount > 0 && (
            <Button variant="secondary" size="sm" icon={<LogOut />} onClick={() => setConfirmRevokeAll(true)}>
              Revoke all other sessions
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <ul className="space-y-2" aria-hidden="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 rounded-md border border-border-muted p-3">
                  <Skeleton className="h-9 w-9" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </li>
              ))}
            </ul>
          ) : isError ? (
            <ErrorState title="Your sessions did not load" onRetry={() => refetch()} isRetrying={isFetching} />
          ) : (
            <ul className="space-y-2">
              {sessions?.map((session) => {
                const revoking = revokeSessionMutation.isPending && revokeSessionMutation.variables === session.id;
                return (
                  <li
                    key={session.id}
                    className="flex flex-col gap-3 rounded-md border border-border-muted bg-bg-subtle p-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-bg-surface text-fg-muted"
                        aria-hidden="true"
                      >
                        <MonitorSmartphone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                          <span className="break-words">{session.userAgent || 'Unknown device'}</span>
                          {session.isCurrent && <Badge variant="default">This device</Badge>}
                        </p>
                        <p className="mt-0.5 text-xs text-fg-muted">
                          Last used {formatDateTime(session.lastUsedAt)}
                          {session.ipAddress && (
                            <>
                              <span className="text-fg-subtle"> from </span>
                              <span className="font-mono">{session.ipAddress}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    {!session.isCurrent && (
                      <Button
                        variant="destructive"
                        size="sm"
                        className="shrink-0 self-start sm:self-center"
                        onClick={() => revokeSessionMutation.mutate(session.id)}
                        isLoading={revoking}
                        disabled={revokeSessionMutation.isPending && !revoking}
                        aria-label={`Revoke session from ${session.ipAddress || 'unknown address'}`}
                      >
                        Revoke
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        isOpen={confirmRevokeAll}
        onClose={() => setConfirmRevokeAll(false)}
        onConfirm={() => revokeAllMutation.mutate()}
        title="Revoke all other sessions?"
        description={`${otherSessionCount} other ${otherSessionCount === 1 ? 'session' : 'sessions'} will be signed out. This device stays signed in.`}
        confirmLabel="Revoke other sessions"
        destructive
        isLoading={revokeAllMutation.isPending}
      />
    </div>
  );
}
