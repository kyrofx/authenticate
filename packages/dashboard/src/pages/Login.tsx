import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input, Card, CardContent } from '@/components/ui';
import { useAuthStore } from '@/stores/auth.store';
import { ApiError } from '@/lib/api';
import logo from '@/assets/logo.png';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const result = await login(email, password, requiresTwoFactor ? totpCode : undefined);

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

            <Button type="submit" className="w-full" isLoading={isLoading}>
              {requiresTwoFactor ? 'Verify' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
