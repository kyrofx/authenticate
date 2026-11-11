import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, ShieldCheck, ExternalLink } from 'lucide-react';
import {
  Badge,
  Button,
  Input,
  PasswordInput,
  Textarea,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  ErrorState,
  IconTile,
  PageHeader,
  Skeleton,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';

export function SettingsPage() {
  const queryClient = useQueryClient();

  const [corsOriginsText, setCorsOriginsText] = useState('');
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileSecretKey, setTurnstileSecretKey] = useState('');

  const corsQuery = useQuery({
    queryKey: ['admin-cors-settings'],
    queryFn: () => api.admin.settings.getCorsOrigins(),
  });
  const corsSettings = corsQuery.data;

  const turnstileQuery = useQuery({
    queryKey: ['admin-turnstile-settings'],
    queryFn: () => api.admin.settings.getTurnstile(),
  });
  const turnstileSettings = turnstileQuery.data;

  useEffect(() => {
    if (corsSettings) {
      setCorsOriginsText(corsSettings.corsOrigins.join('\n'));
    }
  }, [corsSettings]);

  useEffect(() => {
    if (turnstileSettings) {
      setTurnstileSiteKey(turnstileSettings.siteKey);
      setTurnstileSecretKey('');
    }
  }, [turnstileSettings]);

  const updateCorsMutation = useMutation({
    mutationFn: () =>
      api.admin.settings.updateCorsOrigins(
        corsOriginsText
          .split('\n')
          .map((v) => v.trim())
          .filter(Boolean)
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-cors-settings'] });
      toast.success('CORS origins saved');
    },
    onError: (err) =>
      toast.error('Could not save CORS origins', { description: getErrorMessage(err, 'Check the list and try again.') }),
  });

  const updateTurnstileMutation = useMutation({
    mutationFn: () =>
      api.admin.settings.updateTurnstile(turnstileSiteKey.trim(), turnstileSecretKey.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-turnstile-settings'] });
      toast.success('Turnstile settings saved');
    },
    onError: (err) =>
      toast.error('Could not save Turnstile settings', { description: getErrorMessage(err, 'Check both keys and try again.') }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Server-wide configuration. Changes apply to every client." />

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateCorsMutation.mutate();
          }}
        >
          <CardHeader className="flex items-start gap-3">
            <IconTile>
              <Globe />
            </IconTile>
            <div>
              <CardTitle>CORS origins</CardTitle>
              <CardDescription>Allowed origins for cross-origin browser requests.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {corsQuery.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : corsQuery.isError ? (
              <ErrorState
                title="CORS origins did not load"
                onRetry={() => corsQuery.refetch()}
                isRetrying={corsQuery.isFetching}
                className="py-6"
              />
            ) : (
              <Textarea
                label="Allowed origins"
                rows={6}
                className="font-mono text-xs"
                spellCheck={false}
                autoCapitalize="none"
                value={corsOriginsText}
                onChange={(e) => setCorsOriginsText(e.target.value)}
                placeholder={'https://app.kyro.dog\n*.kyro.dog\n*.kyro.boo'}
                hint={
                  <>
                    One origin per line. Wildcards like <code className="code-inline">*.kyro.dog</code> and{' '}
                    <code className="code-inline">*.kyro.boo</code> are supported.
                  </>
                }
              />
            )}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" isLoading={updateCorsMutation.isPending} disabled={!corsQuery.isSuccess}>
              Save CORS origins
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateTurnstileMutation.mutate();
          }}
        >
          <CardHeader className="flex items-start gap-3">
            <IconTile>
              <ShieldCheck />
            </IconTile>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Cloudflare Turnstile</CardTitle>
                {turnstileSettings &&
                  (turnstileSettings.siteKey && turnstileSettings.hasSecretKey ? (
                    <Badge variant="success">Configured</Badge>
                  ) : (
                    <Badge variant="muted">Off</Badge>
                  ))}
              </div>
              <CardDescription>
                Protect login pages with Cloudflare Turnstile captcha verification.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {turnstileQuery.isLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : turnstileQuery.isError ? (
              <ErrorState
                title="Turnstile settings did not load"
                onRetry={() => turnstileQuery.refetch()}
                isRetrying={turnstileQuery.isFetching}
                className="py-6"
              />
            ) : (
              <div className="space-y-4">
                <Input
                  label="Site key"
                  name="turnstile-site-key"
                  className="font-mono text-xs"
                  autoComplete="off"
                  spellCheck={false}
                  value={turnstileSiteKey}
                  onChange={(e) => setTurnstileSiteKey(e.target.value)}
                  placeholder="0x4AAAAAAA..."
                />
                <PasswordInput
                  label="Secret key"
                  name="turnstile-secret-key"
                  className="font-mono text-xs"
                  autoComplete="off"
                  value={turnstileSecretKey}
                  onChange={(e) => setTurnstileSecretKey(e.target.value)}
                  placeholder={turnstileSettings?.hasSecretKey ? 'Secret key configured (enter new value to change)' : '0x4AAAAAAA...'}
                  hint={
                    <>
                      Leave both fields empty to disable Turnstile. Get keys from the{' '}
                      <a
                        href="https://dash.cloudflare.com/turnstile"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-medium text-accent-text underline-offset-2 hover:underline"
                      >
                        Cloudflare dashboard
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                      .
                    </>
                  }
                />
              </div>
            )}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" isLoading={updateTurnstileMutation.isPending} disabled={!turnstileQuery.isSuccess}>
              Save Turnstile settings
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
