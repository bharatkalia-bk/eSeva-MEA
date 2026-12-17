import type { ReactNode } from 'react';
import { IconTile } from './IconTile';
import type { IconName } from './Icon';
import styles from './Patterns.module.css';

/** "Action required" item (DESIGN_SPEC §4.2): icon tile, title, one-line detail, action on the right. */
export function ActionItem({ icon, iconText, title, detail, action }: { icon?: IconName; iconText?: string; title: string; detail: ReactNode; action: ReactNode }) {
  return (
    <div className={styles.actionItem}>
      <IconTile icon={icon}>{iconText}</IconTile>
      <div className={styles.actionText}>
        <div className={styles.actionTitle}>{title}</div>
        <div className={styles.actionDetail}>{detail}</div>
      </div>
      <div className={styles.actionBtn}>{action}</div>
    </div>
  );
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Mission notice row with a date block (DESIGN_SPEC §4.3). `date` is YYYY-MM-DD. */
export function NoticeItem({ date, title, body, important }: { date: string; title: string; body: string; important?: boolean }) {
  const d = new Date(`${date}T00:00:00`);
  const posted = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <li className={styles.notice}>
      <div aria-hidden="true" className={styles.dateBlock}>
        <div className={styles.month}>{MONTHS[d.getMonth()]}</div>
        <div className={styles.day}>{String(d.getDate()).padStart(2, '0')}</div>
      </div>
      <div className={styles.noticeText}>
        <div className={styles.noticeHead}>
          <b className={styles.noticeTitle}>{title}</b>
          {important && <span className={styles.important}>IMPORTANT</span>}
        </div>
        <p className={styles.noticeBody}>{body}</p>
        <span className="sr-only">Posted {posted}</span>
      </div>
    </li>
  );
}
