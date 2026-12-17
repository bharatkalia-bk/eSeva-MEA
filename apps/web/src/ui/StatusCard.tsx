import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import styles from './StatusCard.module.css';

type Props = {
  title: string;
  count: number;
  icon: IconName;
  /** 0–100, drawn as the progress bar */
  percent: number;
  subText: string;
  to: string;
  /** Yellow outline + ACTION NEEDED pill when count > 0 */
  emphasis?: boolean;
};

/** Gradient status card from the dashboard design (DESIGN_SPEC §4.1). The whole card is a link. */
export function StatusCard({ title, count, icon, percent, subText, to, emphasis }: Props) {
  const showAction = emphasis && count > 0;
  return (
    <Link to={to} className={`${styles.card} ${showAction ? styles.emphasis : ''}`}>
      <div className={styles.title}>
        {title}
        {showAction && (
          <>
            {" "}
            <span className={styles.pill}>ACTION NEEDED</span>
          </>
        )}
      </div>
      <div className={styles.row}>
        <span className={styles.count}>{count}</span>
        <Icon name={icon} size={34} className={styles.icon} />
      </div>
      <div aria-hidden="true" className={styles.track}>
        <div className={styles.bar} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
      </div>
      <div className={styles.sub}>{subText}</div>
    </Link>
  );
}
