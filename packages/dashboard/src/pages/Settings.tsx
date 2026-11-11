import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Input,
  PasswordInput,
  Textarea,
  ErrorState,
  PageHeader,
  Section,
  Skeleton,
  Status,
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
      toast.success('CORS origins saved.');
    },
    onError: (err) =>
      toast.error('CORS origins were not saved.', { description: getErrorMessage(err, 'Check the list and try again.') }),
  });

  const updateTurnstileMutation = useMutation({
    mutationFn: () =>
      api.admin.settings.updateTurnstile(turnstileSiteKey.trim(), turnstileSecretKey.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-turnstile-settings'] });
      toast.success('Turnstile settings saved.');
    },
    onError: (err) =>
      toast.error('Turnstile settings were not saved.', {
        description: getErrorMessage(err, 'Check both keys and try again.'),
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />

      <div>
        <Section title="CORS origins" description="Allowed origins for cross-origin browser requests.">
          <form
            aria-busy={corsQuery.isLoading || undefined}
            onSubmit={(e) => {
              e.preventDefault();
              updateCorsMutation.mutate();
            }}
            className="grid gap-4"
          >
            {corsQuery.isLoading ? (
              <Skeleton className="h-24" />
            ) : corsQuery.isError ? (
              <ErrorState
                message="CORS origins could not be loaded. The server did not respond."
                onRetry={() => corsQuery.refetch()}
                isRetrying={corsQuery.isFetching}
              />
            ) : (
              <Textarea
                label="Allowed origins"
                rows={6}
                mono
                spellCheck={false}
                autoCapitalize="none"
                value={corsOriginsText}
                onChange={(e) => setCorsOriginsText(e.target.value)}
                placeholder={'https://app.kyro.dog\n*.kyro.dog\n*.kyro.boo'}
                hint={
                  <>
                    One origin per line. Wildcards like <code className="chip">*.kyro.dog</code> and{' '}
                    <code className="chip">*.kyro.boo</code> are supported.
                  </>
                }
              />
            )}
            {/* Saving stays disabled until the current values have loaded, so a failed load cannot overwrite them with blanks. */}
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="solid"
                isLoading={updateCorsMutation.isPending}
                loadingLabel="Saving"
                disabled={!corsQuery.isSuccess}
              >
                Save CORS origins
              </Button>
            </div>
          </form>
        </Section>

        <Section
          title="Cloudflare Turnstile"
          description="Protect login pages with Cloudflare Turnstile captcha verification."
        >
          <form
            aria-busy={turnstileQuery.isLoading || undefined}
            onSubmit={(e) => {
              e.preventDefault();
              updateTurnstileMutation.mutate();
            }}
            className="grid gap-4"
          >
            {turnstileQuery.isLoading ? (
              <>
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
              </>
            ) : turnstileQuery.isError ? (
              <ErrorState
                message="Turnstile settings could not be loaded. The server did not respond."
                onRetry={() => turnstileQuery.refetch()}
                isRetrying={turnstileQuery.isFetching}
              />
            ) : (
              <>
                {turnstileSettings &&
                  (turnstileSettings.siteKey && turnstileSettings.hasSecretKey ? (
                    <Status tone="success">Configured</Status>
                  ) : (
                    <Status tone="off">Off</Status>
                  ))}
                <Input
                  label="Site key"
                  name="turnstile-site-key"
                  mono
                  autoComplete="off"
                  spellCheck={false}
                  value={turnstileSiteKey}
                  onChange={(e) => setTurnstileSiteKey(e.target.value)}
                  placeholder="0x4AAAAAAA..."
                />
                <PasswordInput
                  label="Secret key"
                  name="turnstile-secret-key"
                  mono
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
                        className="type-link"
                      >
                        Cloudflare Turnstile dashboard
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                      .
                    </>
                  }
                />
              </>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="solid"
                isLoading={updateTurnstileMutation.isPending}
                loadingLabel="Saving"
                disabled={!turnstileQuery.isSuccess}
              >
                Save Turnstile settings
              </Button>
            </div>
          </form>
        </Section>
      </div>
    </div>
  );
}
