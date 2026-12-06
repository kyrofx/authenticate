import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import {
  Alert,
  Button,
  Input,
  PasswordInput,
  CopyButton,
  CopyField,
  Modal,
  PageHeader,
  Secret,
  Section,
  Status,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { getErrorMessage } from '@/lib/utils';
import { PqUpgradeNotice } from '@/components/PqUpgradeNotice';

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
      toast.success(
        user?.pqSecured === false
          ? 'Password changed. This account now has post-quantum protection.'
          : 'Password changed.'
      );
      // Refresh the profile so the upgrade notice goes away.
      checkAuth().catch(() => {});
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
      toast.error('Two-factor setup did not start.', { description: getErrorMessage(err, 'Try again.') });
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
      toast.success('Two-factor authentication disabled.');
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
      <PageHeader title="Security" />

      <PqUpgradeNotice
        action={
          <Button
            size="sm"
            onClick={() => {
              setError('');
              setConfirmError('');
              setShowPasswordModal(true);
            }}
          >
            Change password
          </Button>
        }
      />

      <div>
        <Section title="Password" description="Change your account password">
          <Button
            onClick={() => {
              setError('');
              setConfirmError('');
              setShowPasswordModal(true);
            }}
          >
            Change password
          </Button>
        </Section>

        <Section
          title="Two-factor authentication"
          description={
            user?.totpEnabled
              ? 'Two-factor authentication is enabled'
              : 'Add an extra layer of security to your account'
          }
        >
          <div className="flex flex-wrap items-center gap-4">
            {user?.totpEnabled ? (
              <>
                <Status tone="success" icon={<CircleCheck />}>
                  On
                </Status>
                <Button
                  variant="danger"
                  onClick={() => {
                    setError('');
                    setShow2FAModal(true);
                  }}
                >
                  Disable two-factor authentication
                </Button>
              </>
            ) : (
              <>
                <Status tone="off">Off</Status>
                <Button
                  onClick={() => {
                    setError('');
                    setup2FAMutation.mutate();
                  }}
                  isLoading={setup2FAMutation.isPending}
                  loadingLabel="Starting setup"
                >
                  Enable two-factor authentication
                </Button>
              </>
            )}
          </div>
        </Section>
      </div>

      <Modal
        isOpen={showPasswordModal}
        onClose={closePasswordModal}
        title="Change password"
        footer={
          <>
            <Button onClick={closePasswordModal}>Cancel</Button>
            <Button
              type="submit"
              form="change-password-form"
              variant="solid"
              isLoading={changePasswordMutation.isPending}
              loadingLabel="Changing password"
            >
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
          className="grid gap-4"
        >
          {error && <Alert variant="danger">{error}</Alert>}
          {/* Lets password managers attach the new password to the right account. */}
          <input type="text" name="username" autoComplete="username" value={user?.email || ''} readOnly hidden />
          <PasswordInput
            label="Current password"
            name="current-password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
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
          />
        </form>
      </Modal>

      <Modal
        isOpen={show2FAModal}
        onClose={close2FAModal}
        title={user?.totpEnabled ? 'Disable two-factor authentication' : 'Enable two-factor authentication'}
        description={
          user?.totpEnabled
            ? 'Enter a code from your authenticator app. After this, only your password protects the account.'
            : 'Scan the QR code with an authenticator app, then enter the 6-digit code it shows.'
        }
        footer={
          <>
            <Button onClick={close2FAModal}>Cancel</Button>
            <Button
              type="submit"
              form="two-factor-form"
              isLoading={twoFactorPending}
              loadingLabel={user?.totpEnabled ? 'Disabling' : 'Enabling'}
              variant={user?.totpEnabled ? 'danger' : 'solid'}
            >
              {user?.totpEnabled ? 'Disable two-factor' : 'Enable two-factor'}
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
          className="grid gap-4"
        >
          {error && <Alert variant="danger">{error}</Alert>}

          {!user?.totpEnabled && totpQrCode && (
            <>
              {/* A QR code needs its own light ground to scan; the image carries it. */}
              <img
                src={totpQrCode}
                alt="QR code for your authenticator app"
                className="h-[176px] w-[176px] justify-self-center rounded-lg border"
              />
              <CopyField label="Or enter this code manually:" value={totpSecret} copyLabel="setup key" wrap />
            </>
          )}

          <Input
            type="text"
            name="totp-code"
            label="Verification code"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder="000000"
            controlSize="lg"
            className="code-input"
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
          />
        </form>
      </Modal>

      <Modal
        isOpen={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        dismissible={false}
        title="Recovery codes"
        description="Two-factor authentication is on."
        footer={
          <Button variant="solid" onClick={() => setShowRecoveryModal(false)}>
            I have saved them
          </Button>
        }
      >
        <Secret message="These codes are shown once. Save these codes in a safe place. You can use them to access your account if you lose your authenticator.">
          <ul
            className="code-block grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2"
            aria-label="Recovery codes"
          >
            {recoveryCodes.map((code, i) => (
              <li key={i} className="select-all">
                {code}
              </li>
            ))}
          </ul>
          <div>
            <CopyButton value={recoveryCodes.join('\n')} label="all codes" showLabel />
          </div>
        </Secret>
      </Modal>
    </div>
  );
}
