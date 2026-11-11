import { cn, initialOf } from '@/lib/utils';

export interface AvatarProps {
  src?: string | null;
  /** Used for the fallback initial. */
  name?: string | null;
  /** md 24px (kn-avatar), lg 32px (kn-avatar-lg). xl 48px is for the profile photo only. */
  size?: 'md' | 'lg' | 'xl';
  className?: string;
}

const sizes = {
  md: 'h-6 w-6 text-label',
  lg: 'h-8 w-8 text-small',
  xl: 'h-12 w-12 text-h3',
};

export function Avatar({ src, name, size = 'md', className }: AvatarProps) {
  return (
    <span
      className={cn(
        'inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full bg-bg-selected font-sans font-medium uppercase tracking-normal text-text',
        sizes[size],
        className
      )}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : initialOf(name)}
    </span>
  );
}
