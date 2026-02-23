import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input, Card, CardContent } from '@/components/ui';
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
    }
    widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
      sitekey: turnstileSiteKey,
      theme: 'dark',
      callback: (token: string) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(null),
      'error-callback': () => setTurnstileToken(null),
    });
  }, [turnstileSiteKey]);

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
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardContent className="pt-6">
          <div className="flex justify-center mb-6">
            <img src={logo} alt="Aegis by KyroNet" className="h-10" />
          </div>
          <p className="text-fg-muted text-center text-sm mb-6">
            Sign in to Aegis
          </p>

          {verified === '1' && (
            <div className="bg-accent-muted border border-accent text-accent px-4 py-3 rounded-sm text-sm mb-4">
              Email verified successfully. You can now sign in.
            </div>
          )}

          {verified === '0' && (
            <div className="bg-error-muted border border-error text-error px-4 py-3 rounded-sm text-sm mb-4">
              Email verification failed. The link may be invalid or expired.
            </div>
          )}

          {error && (
            <div className="bg-error-muted border border-error text-error px-4 py-3 rounded-sm text-sm mb-4">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              type="email"
              label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoFocus={!requiresTwoFactor}
              disabled={requiresTwoFactor}
            />

            <Input
              type="password"
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              disabled={requiresTwoFactor}
            />

            {requiresTwoFactor && (
              <Input
                type="text"
                label="Two-factor code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000"
                className="font-mono text-center tracking-widest"
                maxLength={20}
                autoFocus
              />
            )}

            {turnstileSiteKey && (
              <div className="flex justify-center">
                <div ref={turnstileRef} />
              </div>
            )}

            <Button type="submit" className="w-full" isLoading={isLoading}>
              {requiresTwoFactor ? 'Verify' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
