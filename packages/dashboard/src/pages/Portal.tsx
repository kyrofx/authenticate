import { useState, useRef, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Mail, CheckCircle, AlertCircle, Camera, X } from 'lucide-react';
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

const LOCALE_OPTIONS = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'fr-FR', label: 'French' },
  { value: 'de-DE', label: 'German' },
  { value: 'es-ES', label: 'Spanish' },
  { value: 'pt-BR', label: 'Portuguese (Brazil)' },
  { value: 'ja-JP', label: 'Japanese' },
  { value: 'zh-CN', label: 'Chinese (Simplified)' },
  { value: 'ko-KR', label: 'Korean' },
  { value: 'it-IT', label: 'Italian' },
  { value: 'nl-NL', label: 'Dutch' },
  { value: 'ru-RU', label: 'Russian' },
  { value: 'ar-SA', label: 'Arabic' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'sv-SE', label: 'Swedish' },
  { value: 'da-DK', label: 'Danish' },
  { value: 'nb-NO', label: 'Norwegian' },
  { value: 'fi-FI', label: 'Finnish' },
  { value: 'pl-PL', label: 'Polish' },
  { value: 'tr-TR', label: 'Turkish' },
];

function getGroupedTimezones(): Record<string, string[]> {
  try {
    const zones = (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf('timeZone');
    const grouped: Record<string, string[]> = {};
    for (const tz of zones) {
      const region = tz.split('/')[0];
      if (!grouped[region]) grouped[region] = [];
      grouped[region].push(tz);
    }
    return grouped;
  } catch {
    return {
      America: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'],
      Europe: ['Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow'],
      Asia: ['Asia/Tokyo', 'Asia/Shanghai', 'Asia/Kolkata', 'Asia/Dubai'],
      Pacific: ['Pacific/Auckland', 'Pacific/Honolulu'],
      Australia: ['Australia/Sydney', 'Australia/Perth'],
    };
  }
}

export function PortalPage() {
  const { user, checkAuth } = useAuthStore();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupedTimezones = useMemo(() => getGroupedTimezones(), []);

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

  const uploadAvatarMutation = useMutation({
    mutationFn: (file: File) => api.auth.uploadAvatar(file),
    onSuccess: () => {
      checkAuth();
      setSuccess('Avatar updated');
      setTimeout(() => setSuccess(''), 3000);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Failed to upload avatar');
      }
    },
  });

  const removeAvatarMutation = useMutation({
    mutationFn: () => api.auth.removeAvatar(),
    onSuccess: () => {
      checkAuth();
      setSuccess('Avatar removed');
      setTimeout(() => setSuccess(''), 3000);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setError(data?.error || 'Failed to remove avatar');
      }
    },
  });

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadAvatarMutation.mutate(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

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
              <div className="relative group">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-16 h-16 rounded-sm bg-accent-muted flex items-center justify-center text-accent text-2xl font-medium overflow-hidden relative"
                >
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    user?.email?.[0]?.toUpperCase() || '?'
                  )}
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Camera className="h-5 w-5 text-white" />
                  </div>
                </button>
                {user?.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => removeAvatarMutation.mutate()}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-error rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="h-3 w-3 text-white" />
                  </button>
                )}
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
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                  />
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Locale</label>
                    <select
                      value={locale}
                      onChange={(e) => setLocale(e.target.value)}
                      className="w-full h-9 bg-bg-base border border-border-default rounded px-3 text-sm"
                    >
                      <option value="">Select locale</option>
                      {LOCALE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.value})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Timezone</label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full h-9 bg-bg-base border border-border-default rounded px-3 text-sm"
                  >
                    <option value="">Select timezone</option>
                    {Object.entries(groupedTimezones).map(([region, zones]) => (
                      <optgroup key={region} label={region}>
                        {zones.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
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
