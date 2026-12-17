import { Link } from 'react-router-dom';
import { PublicLayout } from '../layout/Layouts';
import styles from './StaticPage.module.css';

/** Temporary home page until the landing page is built in Phase 1. */
export function ComingSoon() {
  return (
    <PublicLayout>
      <div className={styles.wrap}>
        <h1 className={styles.h1}>eSeva – build in progress</h1>
        <p>The landing page, registration and login arrive in Phase 1.</p>
        <p>
          Phase 0 delivers the shared design system. <Link to="/styleguide">Open the styleguide</Link> to review it against the approved
          dashboard design.
        </p>
      </div>
    </PublicLayout>
  );
}
