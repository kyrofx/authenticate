import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Key, Shield } from 'lucide-react';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Modal,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';

export function SecurityPage() {
  const { user, checkAuth } = useAuthStore();

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [totpSecret, setTotpSecret] = useState('');
  const [totpQrCode, setTotpQrCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');

  const changePasswordMutation = useMutation({
    mutationFn: () => api.auth.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setShowPasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Failed to change password');
      }
    },
  });

  const setup2FAMutation = useMutation({
    mutationFn: () => api.auth.setupTotp(),
    onSuccess: (data) => {
      setTotpSecret(data.secret);
      setTotpQrCode(data.qrCode);
      setShow2FAModal(true);
    },
  });

  const enable2FAMutation = useMutation({
    mutationFn: () => api.auth.enableTotp(totpSecret, totpCode),
    onSuccess: (data) => {
      setRecoveryCodes(data.recoveryCodes);
      setShow2FAModal(false);
      setShowRecoveryModal(true);
      setTotpCode('');
      checkAuth();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Invalid code');
      }
    },
  });

  const disable2FAMutation = useMutation({
    mutationFn: () => api.auth.disableTotp(totpCode),
    onSuccess: () => {
      setShow2FAModal(false);
      setTotpCode('');
      checkAuth();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Invalid code');
      }
    },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">Security</h1>
        <p className="text-fg-muted mt-1">Manage your account security</p>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-bg-subtle rounded-sm">
                <Key className="h-5 w-5 text-fg-muted" />
              </div>
              <div>
                <CardTitle className="text-base">Password</CardTitle>
                <CardDescription>Change your account password</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Button variant="secondary" onClick={() => setShowPasswordModal(true)}>
              Change Password
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-bg-subtle rounded-sm">
                <Shield className="h-5 w-5 text-fg-muted" />
              </div>
              <div>
                <CardTitle className="text-base">Two-Factor Authentication</CardTitle>
                <CardDescription>
                  {user?.totpEnabled
                    ? 'Two-factor authentication is enabled'
                    : 'Add an extra layer of security to your account'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {user?.totpEnabled ? (
              <Button
                variant="destructive"
                onClick={() => {
                  setError('');
                  setShow2FAModal(true);
                }}
              >
                Disable 2FA
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => setup2FAMutation.mutate()}
                isLoading={setup2FAMutation.isPending}
              >
                Enable 2FA
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        isOpen={showPasswordModal}
        onClose={() => {
          setShowPasswordModal(false);
          setError('');
        }}
        title="Change Password"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newPassword !== confirmPassword) {
              setError('Passwords do not match');
              return;
            }
            changePasswordMutation.mutate();
          }}
          className="space-y-4"
        >
          {error && (
            <div className="bg-error-muted border border-error text-error px-3 py-2 rounded-sm text-sm">
              {error}
            </div>
          )}
          <Input
            type="password"
            label="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <Input
            type="password"
            label="New Password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
          />
          <Input
            type="password"
            label="Confirm Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowPasswordModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={changePasswordMutation.isPending}>
              Change Password
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={show2FAModal}
        onClose={() => {
          setShow2FAModal(false);
          setTotpCode('');
          setError('');
        }}
        title={user?.totpEnabled ? 'Disable Two-Factor Authentication' : 'Enable Two-Factor Authentication'}
      >
        <div className="space-y-4">
          {error && (
            <div className="bg-error-muted border border-error text-error px-3 py-2 rounded-sm text-sm">
              {error}
            </div>
          )}

          {!user?.totpEnabled && totpQrCode && (
            <>
              <div className="flex justify-center p-4 bg-white rounded-lg">
                <img src={totpQrCode} alt="QR Code" className="w-48 h-48" />
              </div>
              <div className="text-center">
                <p className="text-sm text-fg-muted mb-2">Or enter this code manually:</p>
                <code className="font-mono text-sm bg-bg-subtle px-3 py-1 rounded">{totpSecret}</code>
              </div>
            </>
          )}

          <Input
            type="text"
            label="Verification Code"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder="000000"
            className="font-mono text-center tracking-widest"
            maxLength={6}
            autoFocus
          />

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShow2FAModal(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (user?.totpEnabled) {
                  disable2FAMutation.mutate();
                } else {
                  enable2FAMutation.mutate();
                }
              }}
              isLoading={enable2FAMutation.isPending || disable2FAMutation.isPending}
              variant={user?.totpEnabled ? 'destructive' : 'primary'}
            >
              {user?.totpEnabled ? 'Disable' : 'Enable'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        title="Recovery Codes"
        description="Save these codes in a safe place. You can use them to access your account if you lose your authenticator."
      >
        <div className="space-y-4">
          <div className="bg-bg-subtle rounded-sm p-4">
            <div className="grid grid-cols-2 gap-2">
              {recoveryCodes.map((code, i) => (
                <code key={i} className="font-mono text-sm">{code}</code>
              ))}
            </div>
          </div>
          <Button className="w-full" onClick={() => setShowRecoveryModal(false)}>
            I've saved these codes
          </Button>
        </div>
      </Modal>
    </div>
  );
}
