import { useState, useRef, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Mail, CircleCheck, CircleAlert, Camera, Trash2, Pencil } from 'lucide-react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Input,
  Select,
  Textarea,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  ConfirmDialog,
  PageHeader,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { formatDateTime, getErrorMessage } from '@/lib/utils';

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
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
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
      toast.success('Profile updated');
      checkAuth();
    },
    onError: (err) => {
      setError(getErrorMessage(err, 'Failed to update profile'));
    },
  });

  const resendVerificationMutation = useMutation({
    mutationFn: () => api.auth.resendVerification(),
    onSuccess: () => {
      toast.success('Verification email sent', { description: `Check the inbox for ${user?.email}.` });
    },
    onError: (err) => {
      toast.error('Failed to send verification email', { description: getErrorMessage(err, 'Try again in a moment.') });
    },
  });

  const uploadAvatarMutation = useMutation({
    mutationFn: (file: File) => api.auth.uploadAvatar(file),
    onSuccess: () => {
      checkAuth();
      toast.success('Avatar updated');
    },
    onError: (err) => {
      toast.error('Failed to upload avatar', { description: getErrorMessage(err, 'Use a JPEG, PNG, GIF or WebP image.') });
    },
  });

  const removeAvatarMutation = useMutation({
    mutationFn: () => api.auth.removeAvatar(),
    onSuccess: () => {
      checkAuth();
      setConfirmRemoveAvatar(false);
      toast.success('Avatar removed');
    },
    onError: (err) => {
      setConfirmRemoveAvatar(false);
      toast.error('Failed to remove avatar', { description: getErrorMessage(err, 'Try again.') });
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
    <div className="space-y-6">
      <PageHeader title="Profile" description="Manage your account information" />

      <Card>
        <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar src={user?.avatarUrl} name={user?.email} size="xl" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl leading-tight">{user?.displayName || user?.email}</h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-fg-muted">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{user?.email}</span>
              </span>
              {user?.emailVerified ? (
                <Badge variant="success" icon={<CircleCheck />}>
                  Verified
                </Badge>
              ) : (
                <Badge variant="warning" icon={<CircleAlert />}>
                  Unverified
                </Badge>
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={handleAvatarChange}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              <Button
                variant="secondary"
                size="sm"
                icon={<Camera />}
                onClick={() => fileInputRef.current?.click()}
                isLoading={uploadAvatarMutation.isPending}
              >
                {user?.avatarUrl ? 'Change photo' : 'Upload photo'}
              </Button>
              {user?.avatarUrl && (
                <Button variant="ghost" size="sm" icon={<Trash2 />} onClick={() => setConfirmRemoveAvatar(true)}>
                  Remove photo
                </Button>
              )}
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex-wrap gap-x-6 gap-y-1 text-xs text-fg-muted">
          {user?.createdAt && (
            <span>Joined {formatDateTime(user.createdAt)}</span>
          )}
          {user?.lastLoginAt && (
            <span>Last login {formatDateTime(user.lastLoginAt)}</span>
          )}
        </CardFooter>
      </Card>

      {user && !user.emailVerified && (
        <Alert
          variant="warning"
          title="Verify your email address"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => resendVerificationMutation.mutate()}
              isLoading={resendVerificationMutation.isPending}
            >
              Resend email
            </Button>
          }
        >
          Open the verification link emailed to {user.email}. If it has not arrived, send a new one.
        </Alert>
      )}

      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>Personal information</CardTitle>
            <CardDescription>Update your profile details</CardDescription>
          </div>
          {!editing && (
            <Button variant="secondary" size="sm" icon={<Pencil />} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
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
              {error && <Alert variant="error" title={error} />}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  autoFocus
                />
                <Input
                  label="Display name"
                  name="displayName"
                  autoComplete="nickname"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display Name"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="First name"
                  name="firstName"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First"
                />
                <Input
                  label="Last name"
                  name="lastName"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last"
                />
              </div>
              <Textarea
                label="Bio"
                name="bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell us about yourself"
                maxLength={500}
                hint={`${bio.length}/500 characters`}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 000-0000"
                />
                <Select label="Locale" name="locale" value={locale} onChange={(e) => setLocale(e.target.value)}>
                  <option value="">Select locale</option>
                  {LOCALE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.value})
                    </option>
                  ))}
                </Select>
              </div>
              <Select label="Timezone" name="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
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
              </Select>
              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <Button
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
                  Save changes
                </Button>
              </div>
            </form>
          ) : (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <ProfileField label="Username" value={user?.username} />
              <ProfileField label="Display name" value={user?.displayName} />
              <ProfileField label="First name" value={user?.firstName} />
              <ProfileField label="Last name" value={user?.lastName} />
              <ProfileField label="Bio" value={user?.bio} className="sm:col-span-2" />
              <ProfileField label="Phone" value={user?.phone} />
              <ProfileField label="Locale" value={user?.locale} />
              <ProfileField label="Timezone" value={user?.timezone} />
            </dl>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        isOpen={confirmRemoveAvatar}
        onClose={() => setConfirmRemoveAvatar(false)}
        onConfirm={() => removeAvatarMutation.mutate()}
        title="Remove your photo?"
        description="Your profile will show your initial instead. You can upload a new photo at any time."
        confirmLabel="Remove photo"
        destructive
        isLoading={removeAvatarMutation.isPending}
      />
    </div>
  );
}

function ProfileField({
  label,
  value,
  className,
}: {
  label: string;
  value: string | null | undefined;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium text-fg-subtle">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-fg">
        {value || <span className="text-fg-subtle">Not set</span>}
      </dd>
    </div>
  );
}
