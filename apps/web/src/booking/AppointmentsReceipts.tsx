import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppointmentInfo, ReceiptsByApplication } from '@eseva/shared';
import { get } from '../api/client';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { ButtonLink } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { StatusChip } from '../ui/StatusChip';
import { Table } from '../ui/Table';
import styles from './Booking.module.css';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/** Appointments `/appointments`: upcoming with manage links, then past, cancelled and rescheduled ones. */
export function AppointmentsPage() {
  const q = useQuery({ queryKey: ['appointments'], queryFn: () => get<{ upcoming: AppointmentInfo[]; past: AppointmentInfo[] }>('/appointments') });
  const statusText = (a: AppointmentInfo) => (a.status === 'BOOKED' ? 'Attended or past' : a.status === 'CANCELLED' ? 'Cancelled' : 'Rescheduled');
  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Appointments</span>
      </nav>
      <h1 className={styles.h1}>Appointments</h1>
      {q.isLoading && <p role="status">Loading…</p>}
      {q.data && (
        <>
          <Panel aria-labelledby="up-title">
            <h2 id="up-title" className={styles.h2}>
              Upcoming
            </h2>
            {q.data.upcoming.length === 0 ? (
              <p className={styles.muted}>
                No upcoming appointments. When the Mission approves an application, book your visit from <Link to="/applications?tab=action-required">My Applications</Link>.
              </p>
            ) : (
              <ul className={styles.apptCards}>
                {q.data.upcoming.map((a) => (
                  <li key={a.id} className={styles.apptCard}>
                    <Icon name="calendar" size={28} />
                    <div className={styles.apptBody}>
                      <p className={styles.apptWhen}>{a.label}</p>
                      <p className={styles.muted}>
                        {a.applicationNo} · {a.service}
                      </p>
                      <p className={styles.muted}>
                        {a.mission.name}, {a.mission.address}
                      </p>
                    </div>
                    <div className={styles.apptActions}>
                      {a.receiptId && (
                        <a className={styles.download} href={`/api/v1/receipts/${a.receiptId}/download`}>
                          <Icon name="download" size={18} /> Receipt<span className="sr-only"> for {a.applicationNo} (PDF)</span>
                        </a>
                      )}
                      <ButtonLink to={`/applications/${a.applicationId}/book`} size="sm" variant="secondary" aria-label={`Manage appointment for ${a.applicationNo}`}>
                        Manage
                      </ButtonLink>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {q.data.past.length > 0 && (
            <Panel aria-labelledby="past-title">
              <h2 id="past-title" className={styles.h2}>
                Past and changed
              </h2>
              <Table
                caption="Past, cancelled and rescheduled appointments"
                rowKey={(a) => a.id}
                rows={q.data.past}
                columns={[
                  { key: 'when', header: 'Appointment', cell: (a) => a.label },
                  { key: 'no', header: 'Application No.', cell: (a) => <Link to={`/applications/${a.applicationId}`}>{a.applicationNo}</Link> },
                  { key: 'svc', header: 'Service', cell: (a) => a.service },
                  { key: 'st', header: 'Status', cell: statusText },
                ]}
              />
            </Panel>
          )}
        </>
      )}
    </ApplicantPortal>
  );
}

/** Receipts & Downloads `/receipts` (PRD §7.13): re-downloads are marked DUPLICATE [BR-A8-03]. */
export function ReceiptsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['receipts'], queryFn: () => get<ReceiptsByApplication>('/receipts') });
  const label = (t: string) => (t === 'ACKNOWLEDGEMENT' ? 'Acknowledgement receipt' : 'Appointment receipt');
  const validity = (s: string) => (s === 'VALID' ? 'Valid' : s === 'SUPERSEDED' ? 'Not valid – replaced by a newer receipt' : 'Not valid – appointment cancelled');
  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Receipts &amp; Downloads</span>
      </nav>
      <h1 className={styles.h1}>Receipts &amp; Downloads</h1>
      <p className={styles.muted}>Each receipt has a QR code the Mission scans to check it. Downloading again gives a copy marked “DUPLICATE” with the same QR code.</p>
      {q.isLoading && <p role="status">Loading…</p>}
      {q.data && q.data.length === 0 && (
        <Panel>
          <p className={styles.muted}>No receipts yet. You get an acknowledgement receipt when the Mission approves an application, and an appointment receipt when you book.</p>
        </Panel>
      )}
      {q.data?.map((g) => (
        <Panel key={g.applicationId} aria-labelledby={`r-${g.applicationId}`}>
          <div className={styles.groupHead}>
            <h2 id={`r-${g.applicationId}`} className={styles.h2}>
              <Link to={`/applications/${g.applicationId}`}>{g.applicationNo}</Link> · {g.service}
            </h2>
            <StatusChip status={g.status} />
          </div>
          <ul className={styles.receiptList}>
            {g.receipts.map((r) => (
              <li key={r.id} className={r.status !== 'VALID' ? styles.invalid : undefined}>
                <div>
                  <strong>{label(r.type)}</strong>
                  <div className={styles.muted}>
                    Issued {fmt(r.issuedAt)} · {validity(r.status)}
                    {r.downloads > 0 && ` · downloaded ${r.downloads} time${r.downloads === 1 ? '' : 's'}`}
                  </div>
                </div>
                <a
                  className={styles.download}
                  href={`/api/v1/receipts/${r.id}/download`}
                  onClick={() => window.setTimeout(() => void qc.invalidateQueries({ queryKey: ['receipts'] }), 1500)}
                >
                  <Icon name="download" size={18} /> {r.downloads > 0 || r.status !== 'VALID' ? 'Download duplicate' : 'Download'}
                  <span className="sr-only">
                    {' '}
                    {label(r.type).toLowerCase()} for {g.applicationNo} (PDF)
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </ApplicantPortal>
  );
}
