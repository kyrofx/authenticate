import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Shield, CircleCheck } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Input,
  PasswordInput,
  Card,
  CardTitle,
  CardDescription,
  CardContent,
  CopyButton,
  CopyField,
  IconTile,
  Modal,
  PageHeader,
  SecretPanel,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { getErrorMessage } from '@/lib/utils';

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
  const [confirmError, setConfirmError] = useState('');

  const changePasswordMutation = useMutation({
    mutationFn: () => api.auth.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setShowPasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      toast.success('Password changed');
    },
    onError: (err) => {
      setError(getErrorMessage(err, 'Failed to change password'));
    },
  });

  const setup2FAMutation = useMutation({
    mutationFn: () => api.auth.setupTotp(),
    onSuccess: (data) => {
      setTotpSecret(data.secret);
      setTotpQrCode(data.qrCode);
      setShow2FAModal(true);
    },
    onError: (err) => {
      toast.error('Could not start two-factor setup', { description: getErrorMessage(err, 'Try again.') });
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
      setError(getErrorMessage(err, 'Invalid code'));
    },
  });

  const disable2FAMutation = useMutation({
    mutationFn: () => api.auth.disableTotp(totpCode),
    onSuccess: () => {
      setShow2FAModal(false);
      setTotpCode('');
      checkAuth();
      toast.success('Two-factor authentication disabled');
    },
    onError: (err) => {
      setError(getErrorMessage(err, 'Invalid code'));
    },
  });

  const closePasswordModal = () => {
    setShowPasswordModal(false);
    setError('');
    setConfirmError('');
  };

  const close2FAModal = () => {
    setShow2FAModal(false);
    setTotpCode('');
    setError('');
  };

  const twoFactorPending = enable2FAMutation.isPending || disable2FAMutation.isPending;

  return (
    <div className="space-y-6">
      <PageHeader title="Security" description="Manage your account security" />

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <IconTile>
              <KeyRound />
            </IconTile>
            <div className="min-w-0">
              <CardTitle>Password</CardTitle>
              <CardDescription>Change your account password</CardDescription>
            </div>
          </div>
          <Button
            variant="secondary"
            className="shrink-0 self-start sm:self-center"
            onClick={() => {
              setError('');
              setConfirmError('');
              setShowPasswordModal(true);
            }}
          >
            Change password
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <IconTile>
              <Shield />
            </IconTile>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Two-factor authentication</CardTitle>
                {user?.totpEnabled ? (
                  <Badge variant="success" icon={<CircleCheck />}>
                    On
                  </Badge>
                ) : (
                  <Badge variant="muted">Off</Badge>
                )}
              </div>
              <CardDescription>
                {user?.totpEnabled
                  ? 'Two-factor authentication is enabled'
                  : 'Add an extra layer of security to your account'}
              </CardDescription>
            </div>
          </div>
          {user?.totpEnabled ? (
            <Button
              variant="destructive"
              className="shrink-0 self-start sm:self-center"
              onClick={() => {
                setError('');
                setShow2FAModal(true);
              }}
            >
              Disable 2FA
            </Button>
          ) : (
            <Button
              className="shrink-0 self-start sm:self-center"
              onClick={() => {
                setError('');
                setup2FAMutation.mutate();
              }}
              isLoading={setup2FAMutation.isPending}
            >
              Enable 2FA
            </Button>
          )}
        </CardContent>
      </Card>

      <Modal
        isOpen={showPasswordModal}
        onClose={closePasswordModal}
        title="Change password"
        description="Enter your current password, then choose a new one."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={closePasswordModal}>
              Cancel
            </Button>
            <Button type="submit" form="change-password-form" isLoading={changePasswordMutation.isPending}>
              Change password
            </Button>
          </>
        }
      >
        <form
          id="change-password-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (newPassword !== confirmPassword) {
              setConfirmError('Passwords do not match');
              return;
            }
            setConfirmError('');
            setError('');
            changePasswordMutation.mutate();
          }}
          className="space-y-4"
        >
          {error && <Alert variant="error" title={error} />}
          {/* Lets password managers attach the new password to the right account. */}
          <input type="text" name="username" autoComplete="username" value={user?.email || ''} readOnly hidden />
          <PasswordInput
            label="Current password"
            name="current-password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            requiredMark={false}
            autoFocus
          />
          <PasswordInput
            label="New password"
            name="new-password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              if (confirmError && e.target.value === confirmPassword) setConfirmError('');
            }}
            required
            requiredMark={false}
            minLength={8}
            hint="At least 8 characters."
          />
          <PasswordInput
            label="Confirm new password"
            name="confirm-password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (confirmError && e.target.value === newPassword) setConfirmError('');
            }}
            error={confirmError || undefined}
            required
            requiredMark={false}
          />
        </form>
      </Modal>

      <Modal
        isOpen={show2FAModal}
        onClose={close2FAModal}
        title={user?.totpEnabled ? 'Disable two-factor authentication' : 'Enable two-factor authentication'}
        description={
          user?.totpEnabled
            ? 'Enter a code from your authenticator app to confirm. Your account will be protected by your password only.'
            : 'Scan the QR code with an authenticator app, then enter the 6-digit code it shows.'
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={close2FAModal}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="two-factor-form"
              isLoading={twoFactorPending}
              variant={user?.totpEnabled ? 'destructive-solid' : 'primary'}
            >
              {user?.totpEnabled ? 'Disable' : 'Enable'}
            </Button>
          </>
        }
      >
        <form
          id="two-factor-form"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            if (user?.totpEnabled) {
              disable2FAMutation.mutate();
            } else {
              enable2FAMutation.mutate();
            }
          }}
          className="space-y-4"
        >
          {error && <Alert variant="error" title={error} />}

          {!user?.totpEnabled && totpQrCode && (
            <>
              <div className="flex justify-center rounded-lg border border-border bg-white p-4">
                <img src={totpQrCode} alt="QR code for your authenticator app" className="h-44 w-44" />
              </div>
              <CopyField label="Or enter this code manually:" value={totpSecret} copyLabel="setup key" />
            </>
          )}

          <Input
            type="text"
            name="totp-code"
            label="Verification code"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder="000000"
            className="h-11 text-center font-mono text-base tracking-[0.3em] placeholder:tracking-[0.3em]"
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            requiredMark={false}
            autoFocus
          />
        </form>
      </Modal>

      <Modal
        isOpen={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        closeOnBackdrop={false}
        title="Recovery codes"
        description="Two-factor authentication is on. Keep these codes for the day you cannot reach your authenticator."
        size="sm"
        footer={<Button onClick={() => setShowRecoveryModal(false)}>I've saved these codes</Button>}
      >
        <SecretPanel
          title="These codes are shown once"
          message="Save these codes in a safe place. You can use them to access your account if you lose your authenticator."
        >
          <ul className="code-well grid grid-cols-1 gap-x-6 gap-y-1.5 p-3.5 text-sm sm:grid-cols-2" aria-label="Recovery codes">
            {recoveryCodes.map((code, i) => (
              <li key={i} className="select-all font-mono text-fg">
                {code}
              </li>
            ))}
          </ul>
          <CopyButton value={recoveryCodes.join('\n')} label="all codes" showLabel />
        </SecretPanel>
      </Modal>
    </div>
  );
}
