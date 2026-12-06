import { useState, useRef, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CircleCheck, CircleAlert } from 'lucide-react';
import {
  Alert,
  Avatar,
  Button,
  Input,
  Select,
  Textarea,
  ConfirmDialog,
  PageHeader,
  Section,
  Status,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { cn, formatDateTime, getErrorMessage } from '@/lib/utils';
import { PqUpgradeNotice } from '@/components/PqUpgradeNotice';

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
      toast.success('Profile updated.');
      checkAuth();
    },
    onError: (err) => {
      setError(getErrorMessage(err, 'Failed to update profile'));
    },
  });

  const resendVerificationMutation = useMutation({
    mutationFn: () => api.auth.resendVerification(),
    onSuccess: () => {
      toast.success(`Verification email sent to ${user?.email}.`);
    },
    onError: (err) => {
      toast.error('The verification email was not sent.', { description: getErrorMessage(err, 'Try again in a moment.') });
    },
  });

  const uploadAvatarMutation = useMutation({
    mutationFn: (file: File) => api.auth.uploadAvatar(file),
    onSuccess: () => {
      checkAuth();
      toast.success('Photo updated.');
    },
    onError: (err) => {
      toast.error('The photo was not uploaded.', { description: getErrorMessage(err, 'Use a JPEG, PNG, GIF or WebP image.') });
    },
  });

  const removeAvatarMutation = useMutation({
    mutationFn: () => api.auth.removeAvatar(),
    onSuccess: () => {
      checkAuth();
      setConfirmRemoveAvatar(false);
      toast.success('Photo removed.');
    },
    onError: (err) => {
      setConfirmRemoveAvatar(false);
      toast.error('The photo was not removed.', { description: getErrorMessage(err, 'Try again.') });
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
      <PageHeader title="Profile" />

      <PqUpgradeNotice
        action={
          <Link to="/security" className="type-link-quiet whitespace-nowrap">
            Go to Security
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-4">
        <Avatar src={user?.avatarUrl} name={user?.email} size="xl" />
        <div className="grid min-w-0 gap-1">
          <h2 className="truncate text-h2">{user?.displayName || user?.email}</h2>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-text-muted">
            <span className="truncate">{user?.email}</span>
            {user?.emailVerified ? (
              <Status tone="success" icon={<CircleCheck />}>
                Verified
              </Status>
            ) : (
              <Status tone="warning" icon={<CircleAlert />}>
                Unverified
              </Status>
            )}
          </p>
          <p className="type-data flex flex-wrap gap-x-4 text-text-muted">
            {user?.createdAt && <span>Joined {formatDateTime(user.createdAt)}</span>}
            {user?.lastLoginAt && <span>Last login {formatDateTime(user.lastLoginAt)}</span>}
          </p>
        </div>
      </div>

      {user && !user.emailVerified && (
        <Alert
          variant="warning"
          className="max-w-measure"
          action={
            <Button
              size="sm"
              onClick={() => resendVerificationMutation.mutate()}
              isLoading={resendVerificationMutation.isPending}
              loadingLabel="Sending"
            >
              Resend verification email
            </Button>
          }
        >
          Your email address is not verified. Open the verification link emailed to {user.email}.
        </Alert>
      )}

      <div>
        <Section title="Photo" description="JPEG, PNG, GIF or WebP.">
          <div className="flex flex-wrap gap-2">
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
              onClick={() => fileInputRef.current?.click()}
              isLoading={uploadAvatarMutation.isPending}
              loadingLabel="Uploading"
            >
              {user?.avatarUrl ? 'Change photo' : 'Upload photo'}
            </Button>
            {user?.avatarUrl && (
              <Button variant="danger" onClick={() => setConfirmRemoveAvatar(true)}>
                Remove photo
              </Button>
            )}
          </div>
        </Section>

        <Section title="Personal information" description="Update your profile details">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setError('');
                updateProfileMutation.mutate();
              }}
              className="grid gap-4"
            >
              {error && <Alert variant="danger">{error}</Alert>}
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
              <div className="flex justify-end gap-2 max-sm:flex-col-reverse">
                <Button
                  onClick={() => {
                    setEditing(false);
                    setError('');
                    resetForm();
                  }}
                >
                  Discard changes
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={updateProfileMutation.isPending}
                  loadingLabel="Saving"
                >
                  Save changes
                </Button>
              </div>
            </form>
          ) : (
            <div className="grid gap-4">
              <dl>
                <ProfileField label="Username" value={user?.username} mono />
                <ProfileField label="Display name" value={user?.displayName} />
                <ProfileField label="First name" value={user?.firstName} />
                <ProfileField label="Last name" value={user?.lastName} />
                <ProfileField label="Bio" value={user?.bio} />
                <ProfileField label="Phone" value={user?.phone} mono />
                <ProfileField label="Locale" value={user?.locale} mono />
                <ProfileField label="Timezone" value={user?.timezone} mono />
              </dl>
              <div>
                <Button onClick={() => setEditing(true)}>Edit profile</Button>
              </div>
            </div>
          )}
        </Section>
      </div>

      <ConfirmDialog
        isOpen={confirmRemoveAvatar}
        onClose={() => setConfirmRemoveAvatar(false)}
        onConfirm={() => removeAvatarMutation.mutate()}
        title="Remove profile photo"
        description="Your profile shows your initial instead. You can upload a new photo at any time."
        confirmLabel="Remove photo"
        confirmingLabel="Removing photo"
        tone="danger"
        isLoading={removeAvatarMutation.isPending}
      />
    </div>
  );
}

/** One row of the read-only profile (kn-list): the label on the left, the value on the right. */
function ProfileField({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 first:border-t">
      <dt className="shrink-0 text-text-muted">{label}</dt>
      <dd className={cn('min-w-0 whitespace-pre-wrap break-words text-right', mono && value && 'type-data')}>
        {value || <span className="text-text-subtle">Not set</span>}
      </dd>
    </div>
  );
}
