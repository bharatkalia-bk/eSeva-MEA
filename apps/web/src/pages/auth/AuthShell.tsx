import { forwardRef, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min';
import { PublicLayout } from '../../layout/Layouts';
import { Icon } from '../../ui/Icon';
import styles from './Auth.module.css';

/** Two-column auth page (PRD §7.2): 40% blue panel with benefits, 60% white form card. */
export function AuthShell({ title, panelTitle, benefits, children, intro }: { title: string; panelTitle: string; benefits: string[]; intro?: ReactNode; children: ReactNode }) {
  return (
    <PublicLayout>
      <div className={styles.split}>
        <aside className={styles.panel} aria-label="About your eSeva account">
          <p className={styles.panelTitle}>{panelTitle}</p>
          <ul className={styles.benefits}>
            {benefits.map((b) => (
              <li key={b}>
                <span aria-hidden="true" className={styles.tick}>
                  <Icon name="check" size={16} strokeWidth={3} />
                </span>
                {b}
              </li>
            ))}
          </ul>
        </aside>
        <div className={styles.formSide}>
          <div className={styles.card}>
            <h1 className={styles.h1}>{title}</h1>
            {intro && <div className={styles.intro}>{intro}</div>}
            {children}
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

export const ACCOUNT_BENEFITS = [
  'Apply for consular services at any Indian Mission abroad, from home',
  'Upload documents once and track every step of your application',
  'Book your visit to the Mission at a time that suits you',
];

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

/** All countries with dialling codes, sorted by name, for the mobile number country select. */
export const DIAL_CODES = getCountries()
  .map((iso) => ({ iso, name: regionNames?.of(iso) ?? iso, code: getCountryCallingCode(iso) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Nationalities as uppercase country names (INDIA first). */
export const NATIONALITIES = ['INDIA', ...DIAL_CODES.map((c) => c.name.toUpperCase()).filter((n) => n !== 'INDIA')];

/**
 * Date field (PRD §7.2): type DD-MM-YYYY, or use the calendar button which opens the browser's date picker.
 */
export const DateInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'max'> & { onPick: (ddmmyyyy: string) => void; max?: string | number }>(function DateInput(
  { onPick, max, className, ...rest },
  ref,
) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <span className={styles.dateWrap}>
      <input ref={ref} inputMode="numeric" placeholder="DD-MM-YYYY" autoComplete="bday" className={`${styles.dateText} ${className ?? ''}`} {...rest} />
      <button
        type="button"
        className={styles.calBtn}
        aria-label="Choose date from calendar"
        onClick={() => {
          const p = picker.current;
          if (!p) return;
          if ('showPicker' in p) {
            try {
              p.showPicker();
              return;
            } catch {
              /* fall through */
            }
          }
          p.focus();
        }}
      >
        <Icon name="calendar" size={18} />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className={styles.hiddenDate}
        max={max === undefined ? undefined : String(max)}
        onChange={(e) => {
          const [y, m, d] = e.target.value.split('-');
          if (y && m && d) onPick(`${d}-${m}-${y}`);
        }}
      />
    </span>
  );
});
