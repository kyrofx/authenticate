import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Input, PasswordInput, ThemeToggle } from '@/components/ui';
import { useThemeStore } from '@/stores/theme.store';
import { useAuthStore } from '@/stores/auth.store';
import { ApiError, api } from '@/lib/api';
import logo from '@/assets/logo.png';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: {
        sitekey: string;
        theme?: string;
        callback?: (token: string) => void;
        'expired-callback'?: () => void;
        'error-callback'?: () => void;
      }) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const verified = searchParams.get('verified');
  const { login } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const theme = useThemeStore((state) => state.theme);

  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const scriptLoadedRef = useRef(false);

  useEffect(() => {
    api.auth.getTurnstileConfig().then((config) => {
      if (config.enabled && config.siteKey) {
        setTurnstileSiteKey(config.siteKey);
      }
    }).catch(() => {});
  }, []);

  const renderWidget = useCallback(() => {
    if (!turnstileRef.current || !turnstileSiteKey || !window.turnstile) return;
    if (widgetIdRef.current) {
      window.turnstile.remove(widgetIdRef.current);
      // The old widget's token dies with it (e.g. after a theme switch).
      setTurnstileToken(null);
    }
    widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
      sitekey: turnstileSiteKey,
      theme,
      callback: (token: string) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(null),
      'error-callback': () => setTurnstileToken(null),
    });
  }, [turnstileSiteKey, theme]);

  useEffect(() => {
    if (!turnstileSiteKey) return;

    if (window.turnstile) {
      renderWidget();
      return;
    }

    if (scriptLoadedRef.current) return;
    scriptLoadedRef.current = true;

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => renderWidget();
    document.head.appendChild(script);

    return () => {
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [turnstileSiteKey, renderWidget]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (turnstileSiteKey && !turnstileToken) {
      setError('Please complete the captcha verification');
      return;
    }

    setIsLoading(true);

    try {
      const result = await login(
        email,
        password,
        requiresTwoFactor ? totpCode : undefined,
        turnstileToken || undefined,
      );

      if (result.requiresTwoFactor) {
        setRequiresTwoFactor(true);
        setIsLoading(false);
        return;
      }

      navigate('/');
    } catch (err) {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Login failed');
      } else {
        setError('An unexpected error occurred');
      }
      setIsLoading(false);

      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.reset(widgetIdRef.current);
        setTurnstileToken(null);
      }
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden px-4 py-10">
      <div className="aegis-rings" aria-hidden="true" />
      <ThemeToggle className="absolute right-3 top-3 z-10" />

      <main className="relative w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="Aegis by KyroNet" className="logo-img h-12 w-auto" />
        </div>

        <div className="rounded-xl border border-border bg-bg-surface p-6 shadow-lg sm:p-8">
          <h1 className="text-3xl leading-none">{requiresTwoFactor ? 'Two-step verification' : 'Sign in'}</h1>
          <p className="mt-2 text-sm text-fg-muted">
            {requiresTwoFactor
              ? useRecoveryCode
                ? 'Enter one of the recovery codes you saved when you turned on two-factor authentication.'
                : 'Enter the 6-digit code from your authenticator app.'
              : 'Use your Aegis account to manage your profile and security.'}
          </p>

          <div className="mt-6 space-y-4">
            {verified === '1' && (
              <Alert variant="success" title="Email verified">
                You can sign in now.
              </Alert>
            )}

            {verified === '0' && (
              <Alert variant="error" title="Email verification failed">
                The link may be invalid or expired. Sign in and resend it from your profile.
              </Alert>
            )}

            {error && <Alert variant="error" title={error} />}

            <form onSubmit={handleSubmit} className="space-y-4">
              {!requiresTwoFactor ? (
                <>
                  <Input
                    type="email"
                    name="email"
                    label="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="username"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    requiredMark={false}
                    autoFocus
                  />

                  <PasswordInput
                    name="password"
                    label="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                    requiredMark={false}
                  />
                </>
              ) : (
                <>
                  <p className="flex items-center justify-between gap-3 rounded-md border border-border-muted bg-bg-subtle px-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-fg-muted">{email}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRequiresTwoFactor(false);
                        setTotpCode('');
                        setUseRecoveryCode(false);
                        setError('');
                      }}
                      className="shrink-0 text-xs font-medium text-accent-text underline-offset-2 hover:underline"
                    >
                      Not you?
                    </button>
                  </p>

                  <Input
                    type="text"
                    name="totpCode"
                    label={useRecoveryCode ? 'Recovery code' : 'Verification code'}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder={useRecoveryCode ? 'XXXX-XXXX-XXXX' : '000000'}
                    className="h-11 text-center font-mono text-base tracking-[0.3em] placeholder:tracking-[0.3em]"
                    maxLength={20}
                    inputMode={useRecoveryCode ? 'text' : 'numeric'}
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    required
                    requiredMark={false}
                    autoFocus
                  />

                  <button
                    type="button"
                    onClick={() => {
                      setUseRecoveryCode((v) => !v);
                      setTotpCode('');
                    }}
                    className="text-xs font-medium text-fg-muted underline-offset-2 hover:text-fg hover:underline"
                  >
                    {useRecoveryCode ? 'Use an authenticator code instead' : 'Use a recovery code instead'}
                  </button>
                </>
              )}

              {turnstileSiteKey && (
                <div className="flex min-h-[65px] justify-center">
                  <div ref={turnstileRef} />
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" isLoading={isLoading}>
                {requiresTwoFactor ? 'Verify' : 'Sign in'}
              </Button>
            </form>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-fg-subtle">
          Have an invite code?{' '}
          <a href="/register" className="font-medium text-fg-muted underline-offset-2 hover:text-fg hover:underline">
            Create an account
          </a>
        </p>
      </main>
    </div>
  );
}
