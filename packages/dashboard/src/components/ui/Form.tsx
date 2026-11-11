import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown, CircleAlert, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ */
/* Field (kn-field): label, control, help or error                      */
/* ------------------------------------------------------------------ */

interface FieldChromeProps {
  label?: ReactNode;
  /** Help text under the control (kn-help). */
  hint?: ReactNode;
  /** Validation message; replaces the hint and marks the control invalid. */
  error?: ReactNode;
  /** Appends "optional" to the label. */
  optional?: boolean;
  /** Visually hide the label but keep it for assistive tech. */
  hideLabel?: boolean;
}

interface FieldProps extends FieldChromeProps {
  id: string;
  className?: string;
  children: ReactNode;
}

function describedBy(id: string, hint?: ReactNode, error?: ReactNode) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

/*
 * Labels are the sentence-case sans field-label on every Aegis form, admin and
 * portal alike. KyroNET sets internal settings forms in the mono uppercase
 * label; Aegis deliberately does not.
 */
export function Field({ id, label, hint, error, optional, hideLabel, className, children }: FieldProps) {
  return (
    <div className={cn('grid gap-1', className)}>
      {label && (
        <label htmlFor={id} className={cn('type-field-label flex items-baseline gap-2', hideLabel && 'sr-only')}>
          <span>{label}</span>
          {optional && <span className="text-small font-normal text-text-muted">optional</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1 text-small text-danger">
          <CircleAlert className="mt-px" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-small text-text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/* kn-input: an inset well with a border-strong edge. */
const control =
  'w-full rounded-md border border-border-strong bg-bg-inset text-text placeholder:text-text-subtle ' +
  'disabled:cursor-not-allowed disabled:border-border disabled:text-text-subtle ' +
  '[&[readonly]]:text-text-muted aria-[invalid=true]:border-danger';

type ControlSize = 'sm' | 'md' | 'lg';

// md is 32px, and 40px below 640px for touch. sm is for toolbars, lg for the signed-out page.
const controlHeights: Record<ControlSize, string> = {
  sm: 'h-control-sm px-2 text-small',
  md: 'h-control-lg px-3 text-body sm:h-control-md',
  lg: 'h-control-lg px-3 text-body',
};

/* ------------------------------------------------------------------ */
/* Input                                                                */
/* ------------------------------------------------------------------ */

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldChromeProps {
  controlSize?: ControlSize;
  /** Machine values (URLs, IDs, keys) in the mono code style (kn-input-mono). */
  mono?: boolean;
  leftIcon?: ReactNode;
  /** Trailing action inside the control (kn-input-action). */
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
      id,
      controlSize = 'md',
      mono,
      leftIcon,
      rightSlot,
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
        hideLabel={hideLabel}
        className={wrapperClassName}
      >
        <div className="relative">
          {leftIcon && (
            <span
              className={cn(
                'pointer-events-none absolute top-1/2 -translate-y-1/2 text-text-muted',
                controlSize === 'sm' ? 'left-2' : 'left-3'
              )}
              aria-hidden="true"
            >
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(inputId, hint, error)}
            className={cn(
              control,
              controlHeights[controlSize],
              mono && 'font-mono text-code',
              leftIcon && 'pl-8',
              rightSlot && 'pr-control-lg',
              className
            )}
            {...props}
          />
          {rightSlot}
        </div>
      </Field>
    );
  }
);

Input.displayName = 'Input';

/* ------------------------------------------------------------------ */
/* PasswordInput: Input with a show/hide action                         */
/* ------------------------------------------------------------------ */

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'rightSlot'>>((props, ref) => {
  const [visible, setVisible] = useState(false);
  const name = visible ? 'Hide password' : 'Show password';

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
          aria-label={name}
          aria-pressed={visible}
          title={name}
          disabled={props.disabled}
          className="absolute inset-y-0 right-0 grid w-control-lg place-items-center rounded-md text-text-muted hover:text-text disabled:text-text-subtle"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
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
  mono?: boolean;
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, wrapperClassName, label, hint, error, optional, hideLabel, id, mono, rows = 3, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || props.name || autoId;

    return (
      <Field
        id={inputId}
        label={label}
        hint={hint}
        error={error}
        optional={optional}
        hideLabel={hideLabel}
        className={wrapperClassName}
      >
        <textarea
          ref={ref}
          id={inputId}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, hint, error)}
          className={cn(control, 'block resize-y px-3 py-2 text-body', mono && 'font-mono text-code', className)}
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
  ({ className, wrapperClassName, label, hint, error, optional, hideLabel, id, children, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || props.name || autoId;

    return (
      <Field
        id={inputId}
        label={label}
        hint={hint}
        error={error}
        optional={optional}
        hideLabel={hideLabel}
        className={wrapperClassName}
      >
        <div className="relative">
          <select
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(inputId, hint, error)}
            className={cn(control, controlHeights.md, 'appearance-none pr-8', className)}
            {...props}
          >
            {children}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
        </div>
      </Field>
    );
  }
);

Select.displayName = 'Select';

/* ------------------------------------------------------------------ */
/* Checkbox (kn-check)                                                  */
/* ------------------------------------------------------------------ */

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  description?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, className, id, disabled, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || autoId;

    return (
      <label
        htmlFor={inputId}
        className={cn('flex items-start gap-2', disabled ? 'cursor-not-allowed' : 'cursor-pointer', className)}
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          disabled={disabled}
          aria-describedby={description ? `${inputId}-desc` : undefined}
          className="check mt-0.5"
          {...props}
        />
        <span className="min-w-0">
          <span className={cn('block', disabled && 'text-text-subtle')}>{label}</span>
          {description && (
            <span id={`${inputId}-desc`} className="block text-small text-text-muted">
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
/* Switch (kn-toggle): a row with the name, its consequence, the toggle */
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
    <div className={cn('flex items-center justify-between gap-4 py-3', className)}>
      <div className="min-w-0">
        <p id={`${id}-label`} className="font-medium">
          {label}
        </p>
        {description && (
          <p id={`${id}-desc`} className="text-small text-text-muted">
            {description}
          </p>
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
          'relative h-4 w-8 shrink-0 rounded-full border transition-colors duration-80 disabled:cursor-not-allowed disabled:border-border',
          checked ? 'border-text bg-text' : 'border-border-strong bg-bg-inset'
        )}
      >
        <span
          className={cn(
            'absolute left-0.5 top-0.5 h-[10px] w-[10px] rounded-full transition-transform duration-120',
            checked ? 'translate-x-4 bg-bg' : 'bg-text-muted'
          )}
        />
      </button>
    </div>
  );
}
