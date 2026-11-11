import { Moon, Sun } from 'lucide-react';
import { useThemeStore } from '@/stores/theme.store';
import { IconButton } from './Button';

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useThemeStore();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <IconButton
      label={`Switch to ${next} theme`}
      icon={theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      onClick={toggleTheme}
      className={className}
    />
  );
}
