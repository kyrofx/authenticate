import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown, Eye, EyeOff, CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ */
/* Field: label, hint and error wiring shared by every control          */
/* ------------------------------------------------------------------ */

interface FieldChromeProps {
  label?: ReactNode;
  /** Help text under the control. */
  hint?: ReactNode;
  /** Validation message; replaces the hint and marks the control invalid. */
  error?: ReactNode;
  /** Appends "optional" to the label. Required fields get an asterisk automatically. */
  optional?: boolean;
  /** Visually hide the label but keep it for assistive tech. */
  hideLabel?: boolean;
  /** Set false to drop the asterisk where every field is plainly required (sign-in). */
  requiredMark?: boolean;
}

interface FieldProps extends FieldChromeProps {
  id: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function fieldDescribedBy(id: string, hint?: ReactNode, error?: ReactNode) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export function Field({
  id,
  label,
  hint,
  error,
  optional,
  required,
  hideLabel,
  requiredMark = true,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={id}
          className={cn('flex items-baseline gap-1.5 text-sm font-medium text-fg', hideLabel && 'sr-only')}
        >
          <span>{label}</span>
          {required && requiredMark && (
            <span className="text-error" aria-hidden="true">
              *
            </span>
          )}
          {optional && <span className="text-xs font-normal text-fg-subtle">optional</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-xs text-error">
          <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-fg-subtle">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export const controlClass =
  'w-full rounded-md border border-border bg-bg-subtle text-sm text-fg ' +
  'placeholder:text-fg-subtle ' +
  'transition-colors duration-normal ' +
  'hover:border-border-strong ' +
  'focus:outline-none focus:border-border-focus focus:ring-2 focus:ring-accent-muted ' +
  'disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:border-border ' +
  '[&[readonly]]:text-fg-muted ' +
  'aria-[invalid=true]:border-error aria-[invalid=true]:focus:ring-error-muted';

/* ------------------------------------------------------------------ */
/* Input                                                                */
/* ------------------------------------------------------------------ */

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldChromeProps {
  /** Icon inside the control, on the left. */
  leftIcon?: ReactNode;
  /** Element inside the control, on the right (e.g. a toggle button). */
  rightSlot?: ReactNode;
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      wrapperClassName,
      label,
      hint,
      error,
      optional,
      hideLabel,
      requiredMark,
      id,
      leftIcon,
      rightSlot,
      required,
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const inputId = id || props.name || autoId;

    return (
      <Field
        id={inputId}
        label={label}
        hint={hint}
        error={error}
        optional={optional}
        required={required}
        hideLabel={hideLabel}
        requiredMark={requiredMark}
        className={wrapperClassName}
      >
        <div className="relative">
          {leftIcon && (
            <span
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle [&>svg]:h-4 [&>svg]:w-4"
              aria-hidden="true"
            >
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={fieldDescribedBy(inputId, hint, error)}
            className={cn(controlClass, 'h-9 px-3', leftIcon && 'pl-9', rightSlot && 'pr-10', className)}
            {...props}
          />
          {rightSlot && <span className="absolute right-1 top-1/2 -translate-y-1/2">{rightSlot}</span>}
        </div>
      </Field>
    );
  }
);

Input.displayName = 'Input';

/* ------------------------------------------------------------------ */
/* PasswordInput: Input with a show/hide toggle                         */
/* ------------------------------------------------------------------ */

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'rightSlot'>>((props, ref) => {
  const [visible, setVisible] = useState(false);

  return (
    <Input
      ref={ref}
      type={visible ? 'text' : 'password'}
      spellCheck={false}
      autoCapitalize="none"
      rightSlot={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          title={visible ? 'Hide password' : 'Show password'}
          disabled={props.disabled}
          className="flex h-7 w-7 items-center justify-center rounded-sm text-fg-subtle transition-colors hover:text-fg disabled:opacity-50"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      }
      {...props}
    />
  );
});

PasswordInput.displayName = 'PasswordInput';

/* ------------------------------------------------------------------ */
/* Textarea                                                             */
/* ------------------------------------------------------------------ */

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldChromeProps {
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, wrapperClassName, label, hint, error, optional, hideLabel, requiredMark, id, required, rows = 3, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || props.name || autoId;

    return (
      <Field
        id={inputId}
        label={label}
        hint={hint}
        error={error}
        optional={optional}
        required={required}
        hideLabel={hideLabel}
        requiredMark={requiredMark}
        className={wrapperClassName}
      >
        <textarea
          ref={ref}
          id={inputId}
          rows={rows}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescribedBy(inputId, hint, error)}
          className={cn(controlClass, 'block min-h-[4.5rem] resize-y px-3 py-2 leading-relaxed', className)}
          {...props}
        />
      </Field>
    );
  }
);

Textarea.displayName = 'Textarea';

/* ------------------------------------------------------------------ */
/* Select                                                               */
/* ------------------------------------------------------------------ */

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldChromeProps {
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, label, hint, error, optional, hideLabel, requiredMark, id, required, children, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || props.name || autoId;

    return (
      <Field
        id={inputId}
        label={label}
        hint={hint}
        error={error}
        optional={optional}
        required={required}
        hideLabel={hideLabel}
        requiredMark={requiredMark}
        className={wrapperClassName}
      >
        <div className="relative">
          <select
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={fieldDescribedBy(inputId, hint, error)}
            className={cn(controlClass, 'h-9 appearance-none pl-3 pr-9', className)}
            {...props}
          >
            {children}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden="true"
          />
        </div>
      </Field>
    );
  }
);

Select.displayName = 'Select';

/* ------------------------------------------------------------------ */
/* Checkbox                                                             */
/* ------------------------------------------------------------------ */

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  description?: ReactNode;
  /** Render inside a bordered row; used for option lists. */
  boxed?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, boxed, className, id, disabled, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || autoId;

    return (
      <label
        htmlFor={inputId}
        className={cn(
          'flex items-start gap-3',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          boxed &&
            'rounded-md border border-border bg-bg-subtle px-3 py-2.5 transition-colors hover:border-border-strong has-[:checked]:border-accent-border has-[:checked]:bg-accent-muted',
          className
        )}
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          disabled={disabled}
          aria-describedby={description ? `${inputId}-desc` : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-sm"
          {...props}
        />
        <span className="min-w-0">
          <span className="block text-sm text-fg">{label}</span>
          {description && (
            <span id={`${inputId}-desc`} className="mt-0.5 block text-xs text-fg-muted">
              {description}
            </span>
          )}
        </span>
      </label>
    );
  }
);

Checkbox.displayName = 'Checkbox';

/* ------------------------------------------------------------------ */
/* Switch                                                               */
/* ------------------------------------------------------------------ */

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, label, description, disabled, className }: SwitchProps) {
  const id = useId();

  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <span id={`${id}-label`} className="block text-sm text-fg">
          {label}
        </span>
        {description && (
          <span id={`${id}-desc`} className="mt-0.5 block text-xs text-fg-muted">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-normal',
          'disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'border-accent bg-accent' : 'border-border-strong bg-bg-subtle'
        )}
      >
        <span
          className={cn(
            'inline-block h-3.5 w-3.5 rounded-full transition-transform duration-normal',
            checked ? 'translate-x-[18px] bg-accent-fg' : 'translate-x-[3px] bg-fg-muted'
          )}
        />
      </button>
    </div>
  );
}
