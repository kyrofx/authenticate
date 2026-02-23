import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Trash2, LogOut } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function SessionsPage() {
  const queryClient = useQueryClient();

  const { data: sessions } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api.auth.sessions(),
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) => api.auth.revokeSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => api.auth.revokeAllOtherSessions(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  const otherSessionCount = sessions?.filter((s) => !s.isCurrent).length || 0;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">Sessions</h1>
        <p className="text-fg-muted mt-1">Manage your logged-in devices</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-bg-subtle rounded-sm">
                <Monitor className="h-5 w-5 text-fg-muted" />
              </div>
              <div>
                <CardTitle className="text-base">Active Sessions</CardTitle>
                <CardDescription>
                  {sessions?.length === 1
                    ? 'You have 1 active session'
                    : `You have ${sessions?.length || 0} active sessions`}
                </CardDescription>
              </div>
            </div>
            {otherSessionCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => revokeAllMutation.mutate()}
                isLoading={revokeAllMutation.isPending}
              >
                <LogOut className="h-4 w-4 mr-1.5" />
                Revoke all other sessions
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {sessions?.map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between p-3 bg-bg-subtle rounded-sm"
              >
                <div>
                  <p className="text-sm font-medium">
                    {session.userAgent || 'Unknown device'}
                    {session.isCurrent && (
                      <span className="ml-2 text-xs text-accent">(Current)</span>
                    )}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {session.ipAddress} - Last used {formatDateTime(session.lastUsedAt)}
                  </p>
                </div>
                {!session.isCurrent && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => revokeSessionMutation.mutate(session.id)}
                    isLoading={revokeSessionMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
