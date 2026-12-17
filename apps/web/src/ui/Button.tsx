import { forwardRef, useId, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'onDark' | 'onDarkOutline';
type Size = 'md' | 'sm';

type Common = { variant?: ButtonVariant; size?: Size; icon?: ReactNode; children: ReactNode };

export const buttonClass = (variant: ButtonVariant = 'primary', size: Size = 'md', extra?: string) =>
  [styles.btn, styles[variant], size === 'sm' ? styles.sm : '', extra ?? ''].filter(Boolean).join(' ');

type ButtonProps = Common & ButtonHTMLAttributes<HTMLButtonElement> & { disabledReason?: string };

/**
 * Button (PRD §4.3). Disabled buttons stay focusable with aria-disabled so the
 * reason can be read; pass `disabledReason` to expose it.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, children, disabled, disabledReason, className, onClick, type = 'button', ...rest },
  ref,
) {
  const id = useId();
  const reasonId = disabled && disabledReason ? `${id}-reason` : undefined;
  return (
    <>
      <button
        ref={ref}
        type={type}
        className={buttonClass(variant, size, `${disabled ? styles.disabled : ''} ${className ?? ''}`)}
        aria-disabled={disabled || undefined}
        aria-describedby={reasonId}
        title={disabled ? disabledReason : undefined}
        onClick={disabled ? (e) => e.preventDefault() : onClick}
        {...rest}
      >
        {icon}
        {children}
      </button>
      {reasonId && (
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      )}
    </>
  );
});

type LinkProps = Common & AnchorHTMLAttributes<HTMLAnchorElement> & { to: string };

/** A link styled as a button (navigation must stay a real link). */
export function ButtonLink({ variant = 'primary', size = 'md', icon, children, to, className, ...rest }: LinkProps) {
  return (
    <Link to={to} className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
