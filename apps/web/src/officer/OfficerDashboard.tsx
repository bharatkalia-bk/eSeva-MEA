import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { OfficerDashboard as Data, OfficerQueueItem } from '@eseva/shared';
import { get } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Panel } from '../layout/Layouts';
import { greeting, OfficerPortal } from '../portal/Portals';
import { ButtonLink } from '../ui/Button';
import { StatusCard } from '../ui/StatusCard';
import { StatusChip } from '../ui/StatusChip';
import { Table } from '../ui/Table';
import styles from './Officer.module.css';

export const useOfficerDashboard = () => useQuery({ queryKey: ['officer', 'dashboard'], queryFn: () => get<Data>('/officer/dashboard') });

export const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** Mission local time, ticking every 30 seconds ("local time 08:42 EST"). */
export function MissionClock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timezone });
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return (
    <>
      local time {time} {zone}
    </>
  );
}

export function queueColumns(withPassport: boolean) {
  return [
    { key: 'no', header: 'Application No.', cell: (r: OfficerQueueItem) => <Link to={`/officer/applications/${r.id}`}>{r.applicationNo}</Link> },
    { key: 'name', header: 'Applicant', cell: (r: OfficerQueueItem) => r.applicant },
    ...(withPassport ? [{ key: 'pp', header: 'Passport No.', cell: (r: OfficerQueueItem) => <span aria-label={`Passport ending ${r.passportMasked.slice(-4)}`}>{r.passportMasked}</span> }] : []),
    { key: 'service', header: 'Service', cell: (r: OfficerQueueItem) => r.service },
    { key: 'rec', header: 'Received on', cell: (r: OfficerQueueItem) => fmtDay(r.receivedOn) },
    ...(withPassport ? [{ key: 'last', header: 'Last action', cell: (r: OfficerQueueItem) => r.lastAction }] : []),
    {
      key: 'days',
      header: 'Days waiting',
      cell: (r: OfficerQueueItem) => <span className={r.daysWaiting > 15 ? styles.late : undefined}>{['ASSIGNED', 'UNDER_SCRUTINY', 'RESUBMITTED'].includes(r.status) ? r.daysWaiting : '—'}</span>,
    },
    { key: 'status', header: 'Status', cell: (r: OfficerQueueItem) => <StatusChip status={r.status} /> },
    {
      key: 'open',
      header: 'Action',
      cell: (r: OfficerQueueItem) => (
        <ButtonLink to={`/officer/applications/${r.id}`} size="sm" variant={r.status === 'RESUBMITTED' || r.status === 'ASSIGNED' ? 'primary' : 'secondary'} aria-label={`Open ${r.applicationNo}`}>
          Open
        </ButtonLink>
      ),
    },
  ];
}

/** Officer dashboard `/officer/dashboard` (PRD §8.2). */
export function OfficerDashboard() {
  const { me } = useAuth();
  const { data, isLoading, isError } = useOfficerDashboard();
  const maxAge = Math.max(1, ...(data?.ageBuckets.map((b) => b.count) ?? [1]));
  const c = data?.cards;
  const pending = c ? c.new + c.resubmitted + c.scrutiny : 0;
  const pct = (n: number, t: number) => (t ? Math.round((n / t) * 100) : 0);

  return (
    <OfficerPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/officer/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Dashboard</span>
      </nav>
      <div className={styles.intro}>
        <div>
          <h1 className={styles.h1}>
            {greeting()}, {me?.firstName}
          </h1>
          <p className={styles.lead}>
            {data ? (
              <>
                {data.mission.name} · <MissionClock timezone={data.mission.timezone} />
              </>
            ) : (
              me?.mission?.name
            )}
            {me?.lastLoginAt && <> · Last login {new Date(me.lastLoginAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</>}
          </p>
        </div>
        <ButtonLink to="/officer/applications?tab=all" variant="secondary">
          All applications
        </ButtonLink>
      </div>

      {isLoading && <p role="status">Loading your dashboard…</p>}
      {isError && <p className={styles.error}>Your dashboard could not be loaded. Please refresh the page.</p>}

      {data && c && (
        <>
          <section aria-label="Queue summary" className={styles.cards}>
            <StatusCard title="New" count={c.new} icon="inbox" percent={pct(c.new, pending)} subText="Not opened yet" to="/officer/applications?tab=new" />
            <StatusCard title="Resubmitted" count={c.resubmitted} icon="history" percent={pct(c.resubmitted, pending)} subText="Applicant responded" to="/officer/applications?tab=resubmitted" emphasis />
            <StatusCard title="Under scrutiny" count={c.scrutiny} icon="hourglass" percent={pct(c.scrutiny, pending)} subText="Opened, no decision" to="/officer/applications?tab=scrutiny" />
            <StatusCard title="With applicant" count={c.withApplicant} icon="warning" percent={c.withApplicant ? 100 : 0} subText="Objection raised" to="/officer/applications?tab=with-applicant" />
            <StatusCard title="Approved" count={c.approvedThisMonth} icon="shieldCheck" percent={c.approvedThisMonth ? 100 : 0} subText="This month" to="/officer/applications?tab=approved" />
            <StatusCard title="Rejected" count={c.rejectedThisMonth} icon="crossCircle" percent={c.rejectedThisMonth ? 100 : 0} subText="This month" to="/officer/applications?tab=rejected" />
          </section>

          <div className={styles.twoCol}>
            <Panel aria-labelledby="queue-title">
              <div className={styles.panelHead}>
                <h2 id="queue-title" className={styles.h2}>
                  My queue
                </h2>
                <Link to="/officer/applications?tab=all" className={styles.strongLink}>
                  View full queue
                </Link>
              </div>
              <Table
                caption="Applications to work on next: resubmitted first, then oldest first"
                rowKey={(r) => r.id}
                rows={data.queue}
                empty="Your queue is empty. New applications appear here when they are assigned to you."
                columns={queueColumns(false)}
              />
            </Panel>

            <div className={styles.stack}>
              <Panel aria-labelledby="age-title">
                <h2 id="age-title" className={styles.h2}>
                  Pending by age
                </h2>
                <ul className={styles.ageList}>
                  {data.ageBuckets.map((b) => (
                    <li key={b.label}>
                      <span className={styles.ageLabel}>{b.label}</span>
                      <span className={styles.ageTrack} aria-hidden="true">
                        <span className={`${styles.ageBar} ${b.label.startsWith('Over') || b.label.startsWith('16') ? styles.ageBarLate : ''}`} style={{ width: `${(b.count / maxAge) * 100}%` }} />
                      </span>
                      <span className={styles.ageCount}>
                        {b.count}
                        <span className="sr-only"> application{b.count === 1 ? '' : 's'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel aria-labelledby="appt-title">
                <div className={styles.panelHead}>
                  <h2 id="appt-title" className={styles.h2}>
                    Today’s appointments
                  </h2>
                  <Link to="/officer/appointments" className={styles.strongLink}>
                    View day
                  </Link>
                </div>
                {data.todaysAppointments.length === 0 ? (
                  <p className={styles.muted}>No appointments today.</p>
                ) : (
                  <ul className={styles.apptList}>
                    {data.todaysAppointments.map((a) => (
                      <li key={a.applicationId}>
                        <strong>{a.time}</strong> {a.applicant} · <Link to={`/officer/applications/${a.applicationId}`}>{a.applicationNo}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </OfficerPortal>
  );
}
