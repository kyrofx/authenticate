import type { ReactNode } from 'react';
import { Alert } from '@/components/ui';
import { useAuthStore } from '@/stores/auth.store';

export const PQ_UPGRADE_POST_URL = '/blog/upgrade-your-account-to-post-quantum';

/**
 * Shown to accounts created before the post-quantum rollout until their
 * password has been changed once. New accounts never see it.
 */
export function PqUpgradeNotice({ action }: { action: ReactNode }) {
  const user = useAuthStore((state) => state.user);

  // `=== false`: a user object without the field (the brief window after
  // sign-in, before the full profile loads) must not flash the notice.
  if (user?.pqSecured !== false) return null;

  return (
    <Alert variant="warning" action={action}>
      <strong className="font-medium">Upgrade this account to post-quantum protection.</strong>{' '}
      It was created before Aegis moved to post-quantum cryptography. Change your password once to
      replace the credentials from that period.{' '}
      <a href={PQ_UPGRADE_POST_URL} target="_blank" rel="noopener" className="type-link-quiet">
        Why and how
      </a>
    </Alert>
  );
}
