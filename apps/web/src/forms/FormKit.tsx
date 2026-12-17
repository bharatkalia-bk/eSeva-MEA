import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type InputHTMLAttributes } from 'react';
import { PASSWORD_RULES } from '@eseva/shared';
import { post } from '../api/client';
import { Icon } from '../ui/Icon';
import { FormField, Input } from '../ui/FormField';
import styles from './FormKit.module.css';

export type FieldErrors = Record<string, string | undefined>;

/**
 * Error summary shown at the top of a form after a failed submit (PRD §7.2, GOV-style).
 * Receives focus so screen readers announce it; each item links to its field.
 */
export const ErrorSummary = forwardRef<HTMLDivElement, { errors: FieldErrors; labels: Record<string, string>; message?: string }>(function ErrorSummary(
  { errors, labels, message },
  ref,
) {
  const items = Object.entries(errors).filter(([, v]) => !!v) as [string, string][];
  if (!items.length && !message) return null;
  return (
    <div ref={ref} tabIndex={-1} role="alert" aria-labelledby="error-summary-title" className={styles.summary}>
      <h2 id="error-summary-title" className={styles.summaryTitle}>
        <Icon name="alert" size={20} /> There is a problem
      </h2>
      {message && <p className={styles.summaryMsg}>{message}</p>}
      {items.length > 0 && (
        <ul>
          {items.map(([field, msg]) => (
            <li key={field}>
              <a
                href={`#${fieldId(field)}`}
                onClick={(e) => {
                  e.preventDefault();
                  const el = document.getElementById(fieldId(field));
                  el?.focus();
                  el?.scrollIntoView({ block: 'center' });
                }}
              >
                {labels[field] ? `${labels[field]}: ` : ''}
                {msg}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});

/** Stable DOM id for a form field, used by the error summary links. */
export const fieldId = (name: string) => `f-${name}`;

/** Focuses the summary after React has rendered it. */
export function useFocusOnError() {
  const ref = useRef<HTMLDivElement>(null);
  const focus = useCallback(() => window.setTimeout(() => ref.current?.focus(), 0), []);
  return { ref, focus };
}

// ───────────────────────── Password ─────────────────────────

type PasswordProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; showChecklist?: boolean; value?: string; name: string };

/** Password with show/hide button and (optionally) the live policy checklist [BR-A1-03]. */
export const PasswordField = forwardRef<HTMLInputElement, PasswordProps>(function PasswordField({ label, error, showChecklist, value = '', name, ...rest }, ref) {
  const [shown, setShown] = useState(false);
  const listId = useId();
  return (
    <div className={styles.passwordWrap}>
      <FormField label={label} required error={error} hint={showChecklist ? 'Use at least 8 characters with upper and lower case letters, a number and a special character.' : undefined}>
        <Input ref={ref} id={fieldId(name)} name={name} type={shown ? 'text' : 'password'} value={value} {...rest} />
      </FormField>
      <button type="button" className={styles.showBtn} onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-controls={fieldId(name)}>
        {shown ? 'Hide' : 'Show'} {label.toLowerCase()}
      </button>
      {showChecklist && (
        <ul id={listId} className={styles.checklist} aria-label="Password requirements">
          {PASSWORD_RULES.map((r) => {
            const ok = r.test(value);
            return (
              <li key={r.id} className={ok ? styles.ok : undefined}>
                <span aria-hidden="true">{ok ? '✓' : '○'}</span> {r.label}
                <span className="sr-only">{ok ? ' – met' : ' – not met yet'}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});

// ───────────────────────── Captcha ─────────────────────────

export type CaptchaHandle = { refresh: () => void };

/**
 * Captcha (PRD §4.3): SVG image, refresh button, text input and an audio alternative
 * that reads the characters with the Web Speech API.
 */
export const Captcha = forwardRef<CaptchaHandle, { value: string; onChange: (answer: string, captchaId: string) => void; error?: string }>(function Captcha(
  { value, onChange, error },
  ref,
) {
  const [cap, setCap] = useState<{ captchaId: string; svg: string } | null>(null);
  const [status, setStatus] = useState('');
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    setLoadError('');
    try {
      const c = await post<{ captchaId: string; svg: string }>('/auth/captcha');
      setCap(c);
      onChange('', c.captchaId);
    } catch {
      setLoadError('The captcha could not be loaded. Use “Get a new captcha” to try again.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({ refresh }), [refresh]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const speak = async () => {
    if (!cap) return;
    if (!('speechSynthesis' in window)) {
      setStatus('Audio is not supported in this browser. Use “Get a new captcha” for an easier image.');
      return;
    }
    try {
      const { characters } = await post<{ characters: string[] }>(`/auth/captcha/${cap.captchaId}/audio`);
      const u = new SpeechSynthesisUtterance(characters.map((ch) => (/\d/.test(ch) ? ch : ch.toUpperCase())).join(', '));
      u.rate = 0.7;
      u.lang = 'en-IN';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
      setStatus('Playing the captcha characters.');
    } catch {
      setStatus('Audio is no longer available for this captcha. Get a new one and try again.');
    }
  };

  return (
    <div className={styles.captcha}>
      <div className={styles.captchaRow}>
        <div className={styles.captchaImg}>
          {cap ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(cap.svg)}`} alt="Captcha image with 5 letters and numbers" width={160} height={56} /> : <span>Loading…</span>}
        </div>
        <button type="button" className={styles.iconBtn} onClick={() => void refresh()} aria-label="Get a new captcha">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </button>
        <button type="button" className={styles.linkBtn} onClick={() => void speak()}>
          Audio captcha
        </button>
      </div>
      <FormField label="Enter the characters shown in the image" required error={error || loadError} hint="Not case-sensitive">
        <Input
          id={fieldId('captchaAnswer')}
          value={value}
          onChange={(e) => cap && onChange(e.target.value, cap.captchaId)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={10}
          className={styles.captchaInput}
        />
      </FormField>
      <p className="sr-only" role="status">
        {status}
      </p>
    </div>
  );
});

// ───────────────────────── 6-digit code ─────────────────────────

/** Six single-digit boxes with auto-advance and paste support (PRD §7.3). */
export function OtpInput({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');
  const errorId = useId();

  const setAt = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    onChange(next.join('').slice(0, 6));
  };

  return (
    <fieldset className={styles.otp} aria-describedby={error ? errorId : undefined}>
      <legend className={styles.otpLegend}>
        Activation code <span aria-hidden="true" className={styles.req}>*</span>
      </legend>
      <div className={styles.otpRow}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={i === 0 ? fieldId('code') : undefined}
            className={`${styles.otpBox} ${error ? styles.otpError : ''}`}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${i + 1} of 6`}
            aria-invalid={error ? true : undefined}
            value={d}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '');
              if (!v) return setAt(i, '');
              if (v.length > 1) {
                onChange(v.slice(0, 6));
                refs.current[Math.min(v.length, 5)]?.focus();
                return;
              }
              setAt(i, v);
              refs.current[i + 1]?.focus();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !digits[i] && i > 0) {
                refs.current[i - 1]?.focus();
                setAt(i - 1, '');
              }
              if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
              if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
            }}
            onPaste={(e) => {
              const v = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
              if (v) {
                e.preventDefault();
                onChange(v);
                refs.current[Math.min(v.length, 5)]?.focus();
              }
            }}
          />
        ))}
      </div>
      {error && (
        <div id={errorId} className={styles.error}>
          <Icon name="alert" size={16} /> {error}
        </div>
      )}
    </fieldset>
  );
}
