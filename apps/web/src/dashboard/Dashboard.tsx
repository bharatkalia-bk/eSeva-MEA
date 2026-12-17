import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ActionItem, Dashboard as DashboardData } from '@eseva/shared';
import { get } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal, greeting } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { IconTile } from '../ui/IconTile';
import { Icon } from '../ui/Icon';
import { ActionItem as ActionRow, NoticeItem } from '../ui/Patterns';
import { StatusCard } from '../ui/StatusCard';
import { StatusChip } from '../ui/StatusChip';
import { JourneyBar } from '../ui/Stepper';
import { Table } from '../ui/Table';
import styles from './Dashboard.module.css';

export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => get<DashboardData>('/dashboard') });

/** "YYYY-MM-DD" is a calendar date; a full timestamp is shown as a date in the user's own time zone. */
const toDate = (iso: string) => (iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso));
const fmtDate = (iso: string) => toDate(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtShort = (iso: string) => toDate(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

/** "15 Dec 2026, 18:40 IST" in the user's own time zone. */
function fmtLogin(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  const zone = new Intl.DateTimeFormat('en-IN', { timeZoneName: 'short' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return `${date}, ${time} ${zone}`;
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** Applicant dashboard `/dashboard` – built exactly as /design/eseva-applicant-dashboard.html with live data (PRD §7.7). */
export function Dashboard() {
  const { me } = useAuth();
  const { data, isLoading, isError } = useDashboard();
  const isNew = !!data && data.recent.length === 0;

  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Dashboard</span>
      </nav>

      <div className={styles.intro}>
        <div>
          <h1 className={styles.h1}>
            {greeting()}, {me?.firstName}
          </h1>
          <p className={styles.lead}>
            {me?.lastLoginAt ? <>Last login: {fmtLogin(me.lastLoginAt)}</> : <>Welcome to eSeva – this is your first login</>} ·{' '}
            <Link to="/login-history">View login history</Link>
          </p>
        </div>
        <ApplyButton data={data} />
      </div>

      {isLoading && <p role="status">Loading your dashboard…</p>}
      {isError && <p className={styles.error}>Your dashboard could not be loaded. Please refresh the page.</p>}

      {data && (
        <>
          {isNew ? (
            <Welcome data={data} />
          ) : (
            <section aria-label="Application summary" className={styles.cards}>
              <StatusCard title="Total Applications" count={data.summary.total} icon="folder" percent={data.summary.total ? 100 : 0} subText="Submitted to Missions" to="/applications" />
              <StatusCard
                title="Under Process"
                count={data.summary.underProcess}
                icon="hourglass"
                percent={pct(data.summary.underProcess, data.summary.total)}
                subText={`${pct(data.summary.underProcess, data.summary.total)}% of total`}
                to="/applications?tab=in-progress"
              />
              <StatusCard
                title="Approved"
                count={data.summary.approved}
                icon="shieldCheck"
                percent={pct(data.summary.approved, data.summary.total)}
                subText={`${pct(data.summary.approved, data.summary.total)}% of total`}
                to="/applications?tab=approved"
              />
              <StatusCard
                title="Objected"
                count={data.summary.objected}
                icon="warning"
                percent={pct(data.summary.objected, data.summary.total)}
                subText="Needs your action"
                to="/applications?tab=action-required"
                emphasis
              />
              <StatusCard
                title="Rejected"
                count={data.summary.rejected}
                icon="crossCircle"
                percent={pct(data.summary.rejected, data.summary.total)}
                subText={`${pct(data.summary.rejected, data.summary.total)}% of total`}
                to="/applications?tab=rejected"
              />
            </section>
          )}

          <div className={styles.twoCol}>
            <ActionRequired data={data} />
            <Notices data={data} />
          </div>

          {!isNew && (
            <Panel aria-labelledby="ra">
              <div className={styles.panelHead}>
                <h2 id="ra" className={styles.h2}>
                  My recent applications
                </h2>
                <Link to="/applications" className={styles.strongLink}>
                  View all applications
                </Link>
              </div>
              <Table
                caption={`Your ${data.recent.length} most recent applications, with submission and last update dates`}
                rowKey={(r) => r.id}
                rows={data.recent}
                columns={[
                  { key: 'no', header: 'Application No.', width: '22%', cell: (r) => <Link to={`/applications/${r.id}`}>{r.applicationNo}</Link> },
                  { key: 'service', header: 'Service', width: '27%', cell: (r) => r.service },
                  { key: 'sub', header: 'Submitted on', width: '15%', cell: (r) => (r.submittedOn ? fmtDate(r.submittedOn) : <span aria-label="Not submitted yet">—</span>) },
                  { key: 'upd', header: 'Last updated', width: '15%', cell: (r) => fmtDate(r.updatedOn) },
                  { key: 'status', header: 'Status', width: '21%', cell: (r) => <StatusChip status={r.status} /> },
                ]}
              />
            </Panel>
          )}
        </>
      )}
    </ApplicantPortal>
  );
}

/** Apply for a Service – disabled with a reason until the profile is complete and the passport valid (PRD §7.7). */
function ApplyButton({ data }: { data?: DashboardData }) {
  if (data && !data.canApply.ok) {
    return (
      <Button disabled disabledReason={data.canApply.reason} icon={<span aria-hidden="true">+</span>}>
        Apply for a Service
      </Button>
    );
  }
  return (
    <ButtonLink to="/apply" icon={<span aria-hidden="true">+</span>}>
      Apply for a Service
    </ButtonLink>
  );
}

/** Empty state for new users: replaces the cards row (PRD §7.7). */
function Welcome({ data }: { data: DashboardData }) {
  const steps = [
    ['Choose your Mission and service', 'See the documents, fee and instructions before you start.'],
    ['Fill the form and upload documents', 'Your profile details are filled in for you. Save a draft at any time.'],
    ['Submit to the Mission', 'Track every step here and book your visit after approval.'],
  ];
  return (
    <section className={styles.welcome} aria-labelledby="welcome-title">
      <div className={styles.welcomeText}>
        <h2 id="welcome-title" className={styles.welcomeTitle}>
          Start your first application
        </h2>
        <ol className={styles.miniSteps}>
          {steps.map(([t, d], i) => (
            <li key={t}>
              <span aria-hidden="true" className={styles.miniNo}>
                {i + 1}
              </span>
              <span>
                <strong>{t}</strong>
                <br />
                {d}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.welcomeAction}>
        {data.canApply.ok ? (
          <ButtonLink to="/apply" variant="onDark">
            Apply for a Service
          </ButtonLink>
        ) : (
          <>
            <p className={styles.welcomeNote}>{data.canApply.reason}</p>
            <ButtonLink to={data.canApply.reason?.includes('passport') ? '/profile' : '/profile/complete'} variant="onDark">
              {data.canApply.reason?.includes('passport') ? 'Update passport details' : 'Complete your profile'}
            </ButtonLink>
          </>
        )}
      </div>
    </section>
  );
}

function ActionRequired({ data }: { data: DashboardData }) {
  const n = data.actionItems.length;
  return (
    <Panel aria-labelledby="ar" className={styles.stack}>
      <div>
        <h2 id="ar" className={styles.h2}>
          Action required
        </h2>
        <p className={styles.muted}>{n ? `${n} item${n === 1 ? '' : 's'} waiting for you` : 'All up to date'}</p>
      </div>
      {n === 0 && (
        <div className={styles.emptyActions}>
          <Icon name="check" size={22} />
          <span>Nothing needs your attention right now.</span>
        </div>
      )}
      {data.actionItems.map((item, i) => (
        <ActionFor key={i} item={item} />
      ))}
      {data.journey && (
        <div className={styles.journeyWrap}>
          <JourneyBar
            title={`Application journey · ${data.journey.applicationNo}`}
            steps={data.journey.steps.map((s) => ({ label: s.label, state: s.state, detail: s.date ? fmtShort(s.date) : undefined }))}
          />
        </div>
      )}
    </Panel>
  );
}

/** One "Action required" row per rule of PRD §7.7. */
function ActionFor({ item }: { item: ActionItem }) {
  switch (item.type) {
    case 'OBJECTION':
      return (
        <ActionRow
          iconText="!"
          title={`Objection raised – ${item.service}`}
          detail={`${item.applicationNo} · ${item.missionCity} · “${item.remark}”`}
          action={
            <ButtonLink to={`/applications/${item.applicationId}/respond`} size="sm" aria-label={`Respond to objection on ${item.applicationNo}`}>
              Respond
            </ButtonLink>
          }
        />
      );
    case 'BOOK_APPOINTMENT':
      return (
        <ActionRow
          icon="calendar"
          title="Approved – book your appointment"
          detail={`${item.applicationNo} · ${item.service} · ${item.mission}, ${item.hours}`}
          action={
            <ButtonLink to={`/applications/${item.applicationId}/book`} size="sm" aria-label={`Book appointment for ${item.applicationNo}`}>
              Book appointment
            </ButtonLink>
          }
        />
      );
    case 'APPOINTMENT_BOOKED': {
      const when = new Date(item.slotStart).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: item.timezone, timeZoneName: 'short' });
      return (
        <ActionRow
          icon="calendar"
          title={`Appointment booked – ${when}`}
          detail={`${item.applicationNo} · ${item.service} · ${item.mission}`}
          action={
            <ButtonLink to="/receipts" size="sm" variant="secondary" aria-label={`Download receipt for ${item.applicationNo}`}>
              Download receipt
            </ButtonLink>
          }
        />
      );
    }
    case 'SUBMIT_DRAFT':
      return (
        <ActionRow
          icon="file"
          title={`Not submitted yet – ${item.service}`}
          detail={`${item.applicationNo} · ${item.mission} · the draft is deleted in ${item.daysLeft} day${item.daysLeft === 1 ? '' : 's'} if not submitted`}
          action={
            <ButtonLink to={`/apply/${item.applicationId}`} size="sm" aria-label={`Submit to Mission: ${item.applicationNo}`}>
              Submit to Mission
            </ButtonLink>
          }
        />
      );
    case 'PASSPORT_EXPIRY':
      return (
        <ActionRow
          icon="passport"
          title={item.expired ? `Passport expired on ${fmtDate(item.expiryDate)}` : `Passport expires on ${fmtDate(item.expiryDate)}`}
          detail={
            item.expired
              ? 'You cannot apply until you update your passport details.'
              : 'Many services need at least 6 months of validity. Update your passport details after renewal.'
          }
          action={
            <ButtonLink to="/profile" size="sm" variant="secondary" aria-label="Update passport details">
              Update
            </ButtonLink>
          }
        />
      );
  }
}

function Notices({ data }: { data: DashboardData }) {
  return (
    <section aria-labelledby="mn" className={styles.noticePanel}>
      <div className={styles.noticeHead}>
        <IconTile icon="megaphone" tone="soft" size={36} />
        <div>
          <h2 id="mn" className={styles.h2small}>
            {data.notices.mission ? 'Mission notices' : 'Notices'}
          </h2>
          <div className={styles.mutedSmall}>{data.notices.mission?.name ?? 'eSeva – all Missions'}</div>
        </div>
      </div>
      {data.notices.notices.length ? (
        <ul className={styles.noticeList}>
          {data.notices.notices.map((n) => (
            <NoticeItem key={n.id} date={n.date} title={n.title} body={n.body} important={n.important} />
          ))}
        </ul>
      ) : (
        <p className={styles.noNotices}>There are no notices right now.</p>
      )}
      <Link to="/notices" className={styles.viewAll}>
        View all notices
      </Link>
    </section>
  );
}
