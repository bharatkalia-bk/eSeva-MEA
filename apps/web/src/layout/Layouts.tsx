import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { ButtonLink } from '../ui/Button';
import { AppFooter, AppHeader, DemoBanner, GovStrip, Sidebar, UtilityBar, type NavItem } from './Shell';
import styles from './Layouts.module.css';

/** Moves focus to <main> on route change so screen readers announce the new page. */
function useFocusMainOnNavigate() {
  const { pathname } = useLocation();
  // Compare with the previous path (not a "first run" flag) so React StrictMode's
  // double effect run on load does not steal focus from the skip link.
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    document.getElementById('main')?.focus();
    window.scrollTo(0, 0);
  }, [pathname]);
}

/** Public pages (landing, login, register…): no sidebar. */
export function PublicLayout({ children, headerRight, subNav }: { children: ReactNode; headerRight?: ReactNode; subNav?: ReactNode }) {
  useFocusMainOnNavigate();
  return (
    <div className={styles.page}>
      <GovStrip />
      <UtilityBar />
      <DemoBanner />
      <AppHeader
        right={
          headerRight ?? (
            <>
              <ButtonLink to="/login" variant="secondary" size="sm">
                Login
              </ButtonLink>
              <ButtonLink to="/register" size="sm">
                Register
              </ButtonLink>
            </>
          )
        }
      />
      {subNav}
      <main id="main" tabIndex={-1} className={styles.publicMain}>
        {children}
      </main>
      <AppFooter />
    </div>
  );
}

/**
 * Applicant / officer portal: gradient sidebar + workspace.
 * Below 1280px the sidebar becomes a drawer opened by a menu button (PRD §4.4).
 */
export function PortalLayout({
  children,
  nav,
  headerRight,
  onLogout,
}: {
  children: ReactNode;
  nav: NavItem[];
  headerRight?: ReactNode;
  onLogout?: () => void;
}) {
  useFocusMainOnNavigate();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={styles.page}>
      <GovStrip />
      <UtilityBar />
      <DemoBanner />
      <AppHeader
        right={
          <>
            <button
              type="button"
              className={styles.menuButton}
              aria-expanded={open}
              aria-controls="portal-sidebar"
              onClick={() => setOpen((v) => !v)}
            >
              <Icon name={open ? 'close' : 'menu'} size={20} />
              Menu
            </button>
            {headerRight}
          </>
        }
      />
      <div className={styles.portalBody}>
        <div className={`${styles.sidebarWrap} ${open ? styles.sidebarOpen : ''}`}>
          <Sidebar id="portal-sidebar" items={nav} onLogout={onLogout} />
        </div>
        {open && <div className={styles.scrim} onClick={() => setOpen(false)} aria-hidden="true" />}
        <main id="main" tabIndex={-1} className={styles.portalMain}>
          {children}
        </main>
      </div>
      <AppFooter />
    </div>
  );
}

/** White panel with Linen border used for every block in the workspace. */
export function Panel({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={`${styles.panel} ${className ?? ''}`} {...rest}>
      {children}
    </section>
  );
}
