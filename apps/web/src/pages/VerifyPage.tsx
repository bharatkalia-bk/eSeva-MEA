import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ApiError, get } from '../api/client';
import { PublicLayout } from '../layout/Layouts';
import { Icon } from '../ui/Icon';
import styles from './StaticPage.module.css';

type Result = { valid: boolean; receiptStatus: string; type: string; applicationNo: string; applicant: string; status: string; service: string; mission: string; issuedOn: string };

/** Public receipt verification `/verify/:token` (PRD §7.13): masked name, status and Mission only [BR-A8-05, BR-A8-06]. */
export function VerifyPage() {
  const { token } = useParams();
  const q = useQuery({ queryKey: ['verify', token], queryFn: () => get<Result>(`/verify/${token}`), retry: false });
  const r = q.data;
  return (
    <PublicLayout>
      <div className={styles.wrap}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <Link to="/">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Verify receipt</span>
        </nav>
        <h1 className={styles.h1}>Verify receipt</h1>
        {q.isLoading && <p role="status">Checking…</p>}
        {q.error && (
          <div className={`${styles.verify} ${styles.verifyBad}`} role="alert">
            <Icon name="crossCircle" size={28} />
            <p>{q.error instanceof ApiError ? q.error.message : 'This receipt could not be checked. Please try again.'}</p>
          </div>
        )}
        {r && (
          <div className={`${styles.verify} ${r.valid ? styles.verifyOk : styles.verifyBad}`} role="status">
            <Icon name={r.valid ? 'shieldCheck' : 'crossCircle'} size={28} />
            <div>
              <p className={styles.verifyTitle}>{r.valid ? `Valid ${r.type}` : `Not valid – this receipt was ${r.receiptStatus.toLowerCase()}`}</p>
              <dl className={styles.verifyDl}>
                <dt>Application number</dt>
                <dd>{r.applicationNo}</dd>
                <dt>Applicant</dt>
                <dd>{r.applicant}</dd>
                <dt>Service</dt>
                <dd>{r.service}</dd>
                <dt>Status</dt>
                <dd>{r.status}</dd>
                <dt>Mission</dt>
                <dd>{r.mission}</dd>
              </dl>
            </div>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
