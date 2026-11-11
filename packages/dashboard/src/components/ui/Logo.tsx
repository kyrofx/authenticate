import { useThemeStore } from '@/stores/theme.store';
import logoDark from '@/assets/logo.png';
import logoLight from '@/assets/logo-on-light.png';
import wordmarkDark from '@/assets/logo-small.png';
import wordmarkLight from '@/assets/logo-small-on-light.png';

/*
 * Aegis keeps its own name and wordmark inside the KyroNET system. The files
 * are used as drawn: one per theme, never recoloured with a CSS filter.
 *   wordmark  AEGIS alone: the sidebar and top bar
 *   lockup    AEGIS by KyroNET: wherever the logo stands alone (signed-out page)
 */
export function Logo({ variant = 'wordmark', className }: { variant?: 'wordmark' | 'lockup'; className?: string }) {
  const theme = useThemeStore((state) => state.theme);
  const src =
    variant === 'lockup'
      ? theme === 'light'
        ? logoLight
        : logoDark
      : theme === 'light'
        ? wordmarkLight
        : wordmarkDark;

  return <img src={src} alt={variant === 'lockup' ? 'Aegis by KyroNET' : 'Aegis'} className={className} />;
}
