import { STATUS_LABEL, STATUS_TONE, type ApplicationStatus } from '@eseva/shared';
import styles from './StatusChip.module.css';

/** Status chip (PRD §6.3). Text is always visible; colour only reinforces it. */
export function StatusChip({ status }: { status: ApplicationStatus }) {
  const tone = STATUS_TONE[status];
  const label = status === 'OBJECTION_RAISED' ? `! ${STATUS_LABEL[status]}` : STATUS_LABEL[status];
  return <span className={`${styles.chip} ${styles[tone]}`}>{label}</span>;
}

/** Small pill used for counts in the sidebar and tags such as IMPORTANT / ACTION NEEDED. */
export function Badge({ children, tone = 'soft' }: { children: React.ReactNode; tone?: 'soft' | 'line' | 'white' }) {
  return <span className={`${styles.badge} ${styles[`badge_${tone}`]}`}>{children}</span>;
}
