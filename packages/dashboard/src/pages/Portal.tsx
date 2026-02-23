import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Mail, CheckCircle, AlertCircle } from 'lucide-react';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { formatDateTime } from '@/lib/utils';

export function PortalPage() {
  const { user, checkAuth } = useAuthStore();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [username, setUsername] = useState(user?.username || '');
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [locale, setLocale] = useState(user?.locale || '');
  const [timezone, setTimezone] = useState(user?.timezone || '');

  const resetForm = () => {
    setUsername(user?.username || '');
    setDisplayName(user?.displayName || '');
    setFirstName(user?.firstName || '');
    setLastName(user?.lastName || '');
    setBio(user?.bio || '');
    setPhone(user?.phone || '');
    setLocale(user?.locale || '');
    setTimezone(user?.timezone || '');
  };

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      api.auth.updateProfile({
        username: username || null,
        displayName: displayName || null,
        firstName: firstName || null,
        lastName: lastName || null,
        bio: bio || null,
        phone: phone || null,
        locale: locale || null,
        timezone: timezone || null,
      }),
    onSuccess: () => {
      setEditing(false);
      setError('');
      setSuccess('Profile updated');
      checkAuth();
      setTimeout(() => setSuccess(''), 3000);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Failed to update profile');
      }
    },
  });

  const resendVerificationMutation = useMutation({
    mutationFn: () => api.auth.resendVerification(),
    onSuccess: () => {
      setSuccess('Verification email sent');
      setTimeout(() => setSuccess(''), 3000);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Failed to send verification email');
      }
    },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">Profile</h1>
        <p className="text-fg-muted mt-1">Manage your account information</p>
      </div>

      {error && (
        <div className="bg-error-muted border border-error text-error px-4 py-3 rounded-sm text-sm">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-accent-muted border border-accent text-accent px-4 py-3 rounded-sm text-sm">
          {success}
        </div>
      )}

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-sm bg-accent-muted flex items-center justify-center text-accent text-2xl font-medium">
                {user?.email?.[0]?.toUpperCase() || '?'}
              </div>
              <div>
                <CardTitle>{user?.displayName || user?.email}</CardTitle>
                <CardDescription className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5" />
                  {user?.email}
                  {user?.emailVerified ? (
                    <span className="inline-flex items-center gap-1 text-xs text-accent">
                      <CheckCircle className="h-3 w-3" /> Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-error">
                      <AlertCircle className="h-3 w-3" /> Unverified
                      <button
                        onClick={() => resendVerificationMutation.mutate()}
                        className="text-accent hover:underline ml-1"
                        disabled={resendVerificationMutation.isPending}
                      >
                        Resend
                      </button>
                    </span>
                  )}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 text-sm text-fg-muted">
              {user?.createdAt && (
                <span>Joined {formatDateTime(user.createdAt)}</span>
              )}
              {user?.lastLoginAt && (
                <span>Last login {formatDateTime(user.lastLoginAt)}</span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Personal Information</CardTitle>
                <CardDescription>Update your profile details</CardDescription>
              </div>
              {!editing && (
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setError('');
                  updateProfileMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="username"
                  />
                  <Input
                    label="Display Name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display Name"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="First Name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First"
                  />
                  <Input
                    label="Last Name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Bio</label>
                  <textarea
                    className="w-full min-h-20 bg-bg-base border border-border-default rounded px-3 py-2 text-sm"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell us about yourself"
                    maxLength={500}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                  />
                  <Input
                    label="Locale"
                    value={locale}
                    onChange={(e) => setLocale(e.target.value)}
                    placeholder="en-US"
                  />
                </div>
                <Input
                  label="Timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="America/New_York"
                />
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setEditing(false);
                      setError('');
                      resetForm();
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={updateProfileMutation.isPending}>
                    Save Changes
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <ProfileField label="Username" value={user?.username} />
                <ProfileField label="Display Name" value={user?.displayName} />
                <div className="grid grid-cols-2 gap-4">
                  <ProfileField label="First Name" value={user?.firstName} />
                  <ProfileField label="Last Name" value={user?.lastName} />
                </div>
                <ProfileField label="Bio" value={user?.bio} />
                <ProfileField label="Phone" value={user?.phone} />
                <div className="grid grid-cols-2 gap-4">
                  <ProfileField label="Locale" value={user?.locale} />
                  <ProfileField label="Timezone" value={user?.timezone} />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ProfileField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-fg-muted mb-0.5">{label}</p>
      <p className="text-sm">{value || <span className="text-fg-subtle">Not set</span>}</p>
    </div>
  );
}
