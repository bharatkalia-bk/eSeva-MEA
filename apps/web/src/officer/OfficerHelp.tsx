import { Link } from 'react-router-dom';
import { Panel } from '../layout/Layouts';
import { OfficerPortal } from '../portal/Portals';
import styles from './Officer.module.css';

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: 'Your queue',
    items: [
      'You see only the applications assigned to you. New applications are assigned automatically to the officer at the Mission with the fewest pending applications.',
      'The queue lists resubmitted applications first, then the oldest first. Passport numbers are masked in lists; search with the full number.',
      'Opening a New or Resubmitted application marks it Under scrutiny.',
    ],
  },
  {
    title: 'Reviewing an application',
    items: [
      'Details shows the applicant’s profile and the form. For a resubmission, changed fields are marked “Changed”; tick “Compare with previous version” to see old and new values.',
      'Documents shows each document as New, Replaced or Unchanged in this version. Choose one to open it in the viewer.',
      'History shows every status change with remarks to the applicant and internal remarks, and your internal notes.',
    ],
  },
  {
    title: 'Document viewer keys',
    items: ['Tab to the page area, then: Page Up / Page Down to change page, + and − to zoom, 0 to fit the width, R to rotate.', '“Open in new tab” shows the original file.'],
  },
  {
    title: 'Decisions',
    items: [
      'Raise objection: write remarks for the applicant (at least 10 characters) and tick the fields or documents to correct. The applicant sees only these remarks, never internal remarks.',
      'Approve: an acknowledgement receipt with a QR code is emailed to the applicant, who can then book an appointment.',
      'Reject: choose a reason and write remarks. Rejection is final; the applicant must apply again.',
      'Every decision asks you to confirm and is recorded with your name, the time and your IP address. Decisions are unavailable while an objection is with the applicant.',
    ],
  },
  {
    title: 'Appointments and receipts',
    items: [
      'Appointments lists the day’s visits in Mission time. Applicants can reschedule twice and change or cancel up to 24 hours before.',
      'Scanning the QR code on a receipt while you are logged in opens the application if it is assigned to you; otherwise it shows the public check page.',
    ],
  },
];

/** Officer help `/officer/help`: a short guide to the review workflow. */
export function OfficerHelp() {
  return (
    <OfficerPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/officer/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Help</span>
      </nav>
      <h1 className={styles.h1}>Help for Mission officers</h1>
      {SECTIONS.map((s) => (
        <Panel key={s.title} aria-labelledby={`h-${s.title}`}>
          <h2 id={`h-${s.title}`} className={styles.h2}>
            {s.title}
          </h2>
          <ul className={styles.helpList}>
            {s.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </Panel>
      ))}
      <Panel>
        <p className={styles.muted}>
          Technical problems: <a href="mailto:support-eccss@nic.in">support-eccss[at]nic[dot]in</a>
        </p>
      </Panel>
    </OfficerPortal>
  );
}
