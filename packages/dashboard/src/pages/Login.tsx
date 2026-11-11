import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Input, Logo, PasswordInput, ThemeToggle } from '@/components/ui';
import { useThemeStore } from '@/stores/theme.store';
import { useAuthStore } from '@/stores/auth.store';
import { ApiError, api } from '@/lib/api';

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
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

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
      setError('Complete the captcha verification, then sign in.');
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
        setError(data?.error || 'Sign-in failed. Check your email and password and try again.');
      } else {
        setError('Sign-in failed. Check your connection and try again.');
      }
      setIsLoading(false);

      // After an error the email stays filled and focus moves to the password;
      // on the code step the field is cleared and focused.
      if (requiresTwoFactor) {
        setTotpCode('');
        window.setTimeout(() => codeRef.current?.focus(), 0);
      } else {
        window.setTimeout(() => passwordRef.current?.focus(), 0);
      }

      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.reset(widgetIdRef.current);
        setTurnstileToken(null);
      }
    }
  };

  return (
    <>
      <div className="kn-rings" aria-hidden="true" />
      <ThemeToggle className="fixed right-3 top-3 z-10" />

      {/* kn-auth: a 400px column, centred. Controls are control-lg on signed-out pages. */}
      <main className="relative z-[1] grid min-h-[100dvh] content-center justify-items-center gap-4 px-4 py-8">
        <div className="surface-raised grid w-full max-w-auth gap-6 rounded-lg border bg-bg-raised p-8 max-sm:px-4 max-sm:py-6">
          <div className="grid gap-2">
            {/* The lockup PNG carries transparent padding: a 48px box draws it at about 32px. */}
            <Logo variant="lockup" className="-ml-2 -mt-2 mb-2 block h-12 w-auto justify-self-start" />
            <h1 className="text-h2">{requiresTwoFactor ? 'Two-step verification' : 'Sign in'}</h1>
            <p className="text-text-muted">
              {requiresTwoFactor
                ? useRecoveryCode
                  ? 'Enter one of your recovery codes to continue to Aegis.'
                  : 'Enter the 6-digit code from your authenticator app to continue to Aegis.'
                : 'to continue to Aegis'}
            </p>
          </div>

          {verified === '1' && <Alert variant="success">Email verified. Sign in to continue.</Alert>}

          {verified === '0' && (
            <Alert variant="danger">
              Email verification failed. The link is invalid or has expired. Sign in and resend it from your profile.
            </Alert>
          )}

          {error && <Alert variant="danger">{error}</Alert>}

          <form onSubmit={handleSubmit} className="grid gap-4">
            {!requiresTwoFactor ? (
              <>
                <Input
                  type="email"
                  name="email"
                  label="Email"
                  controlSize="lg"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  autoFocus
                />

                <PasswordInput
                  ref={passwordRef}
                  name="password"
                  label="Password"
                  controlSize="lg"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </>
            ) : useRecoveryCode ? (
              <Input
                ref={codeRef}
                type="text"
                name="totpCode"
                label="Recovery code"
                controlSize="lg"
                mono
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                maxLength={20}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
                autoFocus
              />
            ) : (
              <Input
                ref={codeRef}
                type="text"
                name="totpCode"
                label="Authenticator code"
                controlSize="lg"
                className="code-input"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                maxLength={20}
                inputMode="numeric"
                autoComplete="one-time-code"
                spellCheck={false}
                required
                autoFocus
              />
            )}

            {turnstileSiteKey && (
              <div className="flex min-h-[65px] justify-center">
                <div ref={turnstileRef} />
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              block
              isLoading={isLoading}
              loadingLabel={requiresTwoFactor ? 'Verifying' : 'Signing in'}
            >
              {requiresTwoFactor ? 'Verify code' : 'Sign in'}
            </Button>
          </form>

          {requiresTwoFactor && (
            <>
              <hr className="border-0 border-t" />
              <div className="grid justify-items-start gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUseRecoveryCode((v) => !v);
                    setTotpCode('');
                  }}
                  className="type-link-quiet justify-self-start"
                >
                  {useRecoveryCode ? 'Use an authenticator code instead' : 'Use a recovery code instead'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRequiresTwoFactor(false);
                    setTotpCode('');
                    setUseRecoveryCode(false);
                    setError('');
                  }}
                  className="type-link-quiet justify-self-start"
                >
                  Use a different account
                </button>
              </div>
            </>
          )}
        </div>

        <p className="w-full max-w-auth text-center text-small text-text-muted">
          <a href="/register" className="type-link-quiet">
            Create an account with an invite code
          </a>
        </p>
      </main>
    </>
  );
}
