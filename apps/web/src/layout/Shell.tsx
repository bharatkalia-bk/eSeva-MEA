import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { TEXT_SIZES, useAccessibility } from '../a11y/Accessibility';
import { Icon, type IconName } from '../ui/Icon';
import { useToast } from '../ui/Toast';
import { FOOTER_PAGES } from '../pages/footerPages';
import styles from './Shell.module.css';

/** 5px tricolour strip, decorative. */
export function GovStrip() {
  return <div aria-hidden="true" className={styles.govStrip} />;
}

/** Shown on every non-production deployment so the site is never mistaken for the official portal. */
export function DemoBanner() {
  if (import.meta.env.VITE_SHOW_DEMO_BANNER === 'false') return null;
  return (
    <div className={styles.demoBanner} role="note">
      <strong>Demo build</strong> – not the official eSeva portal. Do not enter real personal or passport details.
    </div>
  );
}

/** GIGW utility bar: identity, skip link, screen reader access, text size, contrast, language. */
export function UtilityBar() {
  const { textSize, setTextSize, highContrast, toggleHighContrast } = useAccessibility();
  const toast = useToast();
  const [small, normal, large] = TEXT_SIZES;
  return (
    <div className={styles.utilityBar}>
      <span>
        <span lang="hi">भारत सरकार</span> | Government of India
      </span>
      <div className={styles.utilityActions}>
        <a href="#main" className={styles.onKeyLink}>
          Skip to main content
        </a>
        <Sep />
        <Link to="/screen-reader-access" className={styles.onKeyLink}>
          Screen Reader Access
        </Link>
        <Sep />
        {/* Accessible names start with the visible text (WCAG 2.5.3 label in name) */}
        <button type="button" className={styles.utilBtn} aria-pressed={textSize === small} onClick={() => setTextSize(small)}>
          A-<span className="sr-only"> Decrease text size</span>
        </button>
        <button type="button" className={styles.utilBtn} aria-pressed={textSize === normal} onClick={() => setTextSize(normal)}>
          A<span className="sr-only"> Reset text size</span>
        </button>
        <button type="button" className={styles.utilBtn} aria-pressed={textSize === large} onClick={() => setTextSize(large)}>
          A+<span className="sr-only"> Increase text size</span>
        </button>
        <button type="button" className={styles.utilBtn} aria-pressed={highContrast} onClick={toggleHighContrast}>
          High contrast
        </button>
        <Sep />
        <button type="button" className={`${styles.langBtn} ${styles.langActive}`} aria-pressed="true">
          English
        </button>
        <button type="button" className={styles.langBtn} aria-pressed="false" lang="hi" onClick={() => toast('Hindi version coming soon.', 'info')}>
          हिंदी
        </button>
      </div>
    </div>
  );
}

function Sep() {
  return (
    <span aria-hidden="true" className={styles.sep}>
      |
    </span>
  );
}

/** White header with the MEA lockup; the right side differs per screen. */
export function AppHeader({ right }: { right?: ReactNode }) {
  return (
    <header className={styles.header}>
      <Link to="/" aria-label="eSeva home" className={styles.logoLink}>
        <img src="/mea-logo.png" alt="State Emblem of India – Ministry of External Affairs, Government of India" className={styles.logo} />
      </Link>
      <div aria-hidden="true" className={styles.divider} />
      <div className={styles.titleBlock}>
        <div className={styles.title}>Consular Services</div>
        <div className={styles.subtitle}>SEWA · Indian Consular Services System</div>
      </div>
      {right && <div className={styles.headerRight}>{right}</div>}
    </header>
  );
}

export type NavItem = { to: string; label: string; icon: IconName; badge?: { count: number; srText: string }; end?: boolean };

/** Gradient sidebar for the applicant and officer portals. */
export function Sidebar({ items, onLogout, id }: { items: NavItem[]; onLogout?: () => void; id?: string }) {
  return (
    <nav id={id} aria-label="Main menu" className={styles.sidebar}>
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `${styles.navItem} ${isActive ? styles.navActive : ''}`}>
          <Icon name={item.icon} size={18} />
          <span className={styles.navLabel}>{item.label}</span>
          {item.badge && item.badge.count > 0 && (
            <span className={styles.navBadge}>
              {item.badge.count}
              <span className="sr-only"> {item.badge.srText}</span>
            </span>
          )}
        </NavLink>
      ))}
      {onLogout && (
        <button type="button" className={styles.navItem} onClick={onLogout}>
          <Icon name="logout" size={18} />
          <span className={styles.navLabel}>Logout</span>
        </button>
      )}
      <div className={styles.support}>
        Technical support
        <br />
        <a href="mailto:support-eccss@nic.in" className={styles.supportLink}>
          support-eccss[at]nic[dot]in
        </a>
      </div>
    </nav>
  );
}

const WIM = import.meta.env.VITE_WEB_INFORMATION_MANAGER || '[NAME, DESIGNATION] · [EMAIL]';

/** GIGW footer in the key colour. */
export function AppFooter() {
  const updated = new Date(__BUILD_DATE__).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <footer className={styles.footer}>
      <nav aria-label="Footer" className={styles.footerNav}>
        {FOOTER_PAGES.map((p) => (
          <Link key={p.slug} to={`/${p.slug}`} className={styles.footerLink}>
            {p.title}
          </Link>
        ))}
      </nav>
      <div className={styles.footerMeta}>
        <div>
          Content owned and maintained by Ministry of External Affairs, Government of India.
          <br />
          Web Information Manager: {WIM}
        </div>
        <div className={styles.footerRight}>
          Last updated: {updated} ·{' '}
          <a href="https://www.india.gov.in" target="_blank" rel="noopener noreferrer" className={styles.footerLink}>
            National Portal of India<span className="sr-only"> (opens in new tab)</span>
          </a>
          <br />
          Hosted on National Government Cloud (NGC)
        </div>
      </div>
    </footer>
  );
}
