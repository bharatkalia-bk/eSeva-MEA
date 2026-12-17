import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Icon } from './Icon';
import styles from './FormField.module.css';

type FieldProps = {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  /** Character counter for textareas with maxLength */
  count?: { value: number; max: number };
  children: ReactElement;
};

/**
 * FormField (PRD §4.3): label above, "*" + aria-required, hint under the label,
 * error with icon linked by aria-describedby. Wraps one Input / Select / Textarea.
 */
export function FormField({ label, required, hint, error, count, children }: FieldProps) {
  const id = useId();
  const inputId = (children.props as { id?: string }).id ?? `${id}-input`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const countId = count ? `${id}-count` : undefined;
  const describedBy = [hintId, errorId, countId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`${styles.field} ${error ? styles.hasError : ''}`}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
        {required && (
          <span className={styles.req} aria-hidden="true">
            {' '}*
          </span>
        )}
      </label>
      {hint && (
        <div id={hintId} className={styles.hint}>
          {hint}
        </div>
      )}
      {isValidElement(children) &&
        cloneElement(children as ReactElement<Record<string, unknown>>, {
          id: inputId,
          'aria-required': required || undefined,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy,
        })}
      {count && (
        <div id={countId} className={styles.count} aria-live="polite">
          {count.value} of {count.max} characters
        </div>
      )}
      {error && (
        <div id={errorId} className={styles.error}>
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={`${styles.control} ${className ?? ''}`} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={`${styles.control} ${styles.select} ${className ?? ''}`} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={`${styles.control} ${styles.textarea} ${className ?? ''}`} {...rest} />;
});

/** Checkbox with its label to the right (e.g. declarations, consent). */
export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; error?: string }>(
  function Checkbox({ label, error, id, ...rest }, ref) {
    const auto = useId();
    const cid = id ?? auto;
    const errorId = error ? `${cid}-error` : undefined;
    return (
      <div className={styles.checkField}>
        <div className={styles.checkRow}>
          <input ref={ref} id={cid} type="checkbox" className={styles.checkbox} aria-invalid={error ? true : undefined} aria-describedby={errorId} {...rest} />
          <label htmlFor={cid}>{label}</label>
        </div>
        {error && (
          <div id={errorId} className={styles.error}>
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </div>
        )}
      </div>
    );
  },
);
