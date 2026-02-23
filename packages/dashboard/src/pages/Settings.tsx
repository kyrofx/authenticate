import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, ShieldCheck } from 'lucide-react';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui';
import { api } from '@/lib/api';

export function SettingsPage() {
  const queryClient = useQueryClient();

  const [corsOriginsText, setCorsOriginsText] = useState('');
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileSecretKey, setTurnstileSecretKey] = useState('');

  const { data: corsSettings } = useQuery({
    queryKey: ['admin-cors-settings'],
    queryFn: () => api.admin.settings.getCorsOrigins(),
  });

  const { data: turnstileSettings } = useQuery({
    queryKey: ['admin-turnstile-settings'],
    queryFn: () => api.admin.settings.getTurnstile(),
  });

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
    },
  });

  const updateTurnstileMutation = useMutation({
    mutationFn: () =>
      api.admin.settings.updateTurnstile(turnstileSiteKey.trim(), turnstileSecretKey.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-turnstile-settings'] });
    },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">Settings</h1>
        <p className="text-fg-muted mt-1">Manage server configuration</p>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-bg-subtle rounded-sm">
                <Monitor className="h-5 w-5 text-fg-muted" />
              </div>
              <div>
                <CardTitle className="text-base">CORS Origins</CardTitle>
                <CardDescription>
                  Allowed origins for cross-origin browser requests.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <textarea
              className="w-full min-h-32 bg-bg-base border border-border-default rounded px-3 py-2 text-sm"
              value={corsOriginsText}
              onChange={(e) => setCorsOriginsText(e.target.value)}
              placeholder={'https://app.kyro.dog\n*.kyro.dog\n*.kyro.boo'}
            />
            <p className="text-xs text-fg-muted">
              One origin per line. Wildcards like <code>*.kyro.dog</code> and{' '}
              <code>*.kyro.boo</code> are supported.
            </p>
            <div className="flex justify-end">
              <Button onClick={() => updateCorsMutation.mutate()} isLoading={updateCorsMutation.isPending}>
                Save CORS Origins
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-bg-subtle rounded-sm">
                <ShieldCheck className="h-5 w-5 text-fg-muted" />
              </div>
              <div>
                <CardTitle className="text-base">Cloudflare Turnstile</CardTitle>
                <CardDescription>
                  Protect login pages with Cloudflare Turnstile captcha verification.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              label="Site Key"
              value={turnstileSiteKey}
              onChange={(e) => setTurnstileSiteKey(e.target.value)}
              placeholder="0x4AAAAAAA..."
            />
            <Input
              label="Secret Key"
              type="password"
              value={turnstileSecretKey}
              onChange={(e) => setTurnstileSecretKey(e.target.value)}
              placeholder={turnstileSettings?.hasSecretKey ? 'Secret key configured (enter new value to change)' : '0x4AAAAAAA...'}
            />
            <p className="text-xs text-fg-muted">
              Leave both fields empty to disable Turnstile. Get keys from the{' '}
              <a
                href="https://dash.cloudflare.com/turnstile"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                Cloudflare dashboard
              </a>.
            </p>
            <div className="flex justify-end">
              <Button
                onClick={() => updateTurnstileMutation.mutate()}
                isLoading={updateTurnstileMutation.isPending}
              >
                Save Turnstile Settings
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
