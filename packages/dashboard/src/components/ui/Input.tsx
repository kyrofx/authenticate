import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id || props.name;

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm text-fg-muted">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'w-full px-3 py-2.5 bg-bg-base border border-border rounded-sm text-sm text-fg',
            'placeholder:text-fg-subtle',
            'focus:outline-none focus:border-border-focus focus:ring-2 focus:ring-accent-muted',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            'transition-colors duration-normal',
            error && 'border-error focus:border-error focus:ring-error-muted',
            className
          )}
          {...props}
        />
        {error && (
          <p className="text-sm text-error">{error}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
