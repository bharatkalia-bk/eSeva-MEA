import styles from './Stepper.module.css';

export type StepState = 'done' | 'current' | 'pending' | 'warning';
export type Step = { label: string; state: StepState; detail?: string };

const STATE_TEXT: Record<StepState, string> = {
  done: 'completed',
  current: 'current step',
  pending: 'not started',
  warning: 'needs attention',
};

/**
 * Numbered horizontal stepper for wizards (PRD §4.3): number, label, state.
 * The current step has aria-current="step"; state is also given as text.
 */
export function Stepper({ steps, label }: { steps: Step[]; label: string }) {
  return (
    <nav aria-label={label}>
      <ol className={styles.stepper}>
        {steps.map((s, i) => (
          <li
            key={s.label}
            className={`${styles.step} ${styles[s.state]}`}
            aria-current={s.state === 'current' || s.state === 'warning' ? 'step' : undefined}
          >
            <span className={styles.marker} aria-hidden="true">
              {s.state === 'done' ? '✓' : s.state === 'warning' ? '!' : i + 1}
            </span>
            <span className={styles.text}>
              <span className={styles.label}>{s.label}</span>
              {s.detail && <span className={styles.detail}>{s.detail}</span>}
              <span className="sr-only">, {STATE_TEXT[s.state]}</span>
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Bar-style "Application journey" from the dashboard design (DESIGN_SPEC §4.2). */
export function JourneyBar({ steps, title }: { steps: Step[]; title: string }) {
  return (
    <div>
      <h3 className={styles.journeyTitle}>{title}</h3>
      <ol className={styles.journey} style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => (
          <li key={s.label} aria-current={s.state === 'current' || s.state === 'warning' ? 'step' : undefined}>
            <div aria-hidden="true" className={`${styles.jbar} ${styles[`jbar_${s.state}`]}`} />
            {s.state === 'done' ? (
              <b className={styles.jdone}>✓ {s.label}</b>
            ) : s.state === 'warning' ? (
              <b className={styles.jwarn}>! {s.label}</b>
            ) : s.state === 'current' ? (
              <b className={styles.jcurrent}>{s.label}</b>
            ) : (
              <span>{s.label}</span>
            )}
            <span className="sr-only">, {STATE_TEXT[s.state]}</span>
            {s.detail && (
              <>
                <br />
                {s.detail}
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
