import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api/client';
import { Panel } from '../layout/Layouts';
import { FAQS } from '../pages/landing/faqs';
import { ApplicantPortal } from '../portal/Portals';
import { NoticeItem } from '../ui/Patterns';
import { Table } from '../ui/Table';
import { useDashboard } from './Dashboard';
import styles from './Dashboard.module.css';

function Crumb({ current }: { current: string }) {
  return (
    <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
      <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">{current}</span>
    </nav>
  );
}

type Login = { at: string; success: boolean; ip: string | null; userAgent: string | null };

/** Short browser/OS description from a user-agent string. */
function device(ua: string | null) {
  if (!ua) return 'Unknown';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return [browser, os].filter(Boolean).join(' on ');
}

/** Login history: last 10 logins with IP (PRD §7.7). */
export function LoginHistory() {
  const q = useQuery({ queryKey: ['login-history'], queryFn: () => get<Login[]>('/me/login-history') });
  return (
    <ApplicantPortal>
      <Crumb current="Login history" />
      <h1 className={styles.h1}>Login history</h1>
      <p className={styles.lead}>Your last 10 login attempts. If you see one that was not you, change your password straight away.</p>
      <Panel>
        <Table
          caption="Your last 10 login attempts with date, result, IP address and device"
          rowKey={(r) => r.at + r.ip}
          rows={q.data ?? []}
          empty={q.isLoading ? 'Loading…' : 'No logins recorded yet.'}
          columns={[
            { key: 'at', header: 'Date and time', cell: (r) => new Date(r.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) },
            { key: 'result', header: 'Result', cell: (r) => (r.success ? 'Successful' : 'Failed – wrong password or locked') },
            { key: 'ip', header: 'IP address', cell: (r) => r.ip ?? '—' },
            { key: 'device', header: 'Device', cell: (r) => device(r.userAgent) },
          ]}
        />
        <p className={styles.muted} style={{ marginTop: 14 }}>
          <Link to="/change-password">Change password</Link>
        </p>
      </Panel>
    </ApplicantPortal>
  );
}

type Notice = { id: string; title: string; body: string; important: boolean; date: string };

/** All active notices for the user's Mission (or portal-wide) [F11]. */
export function NoticesPage() {
  const dash = useDashboard();
  const mission = dash.data?.notices.mission ?? null;
  const q = useQuery({
    queryKey: ['notices', mission?.id ?? 'portal', 'all'],
    queryFn: () => get<Notice[]>(`/notices?limit=50${mission ? `&missionId=${mission.id}` : ''}`),
    enabled: !dash.isLoading,
  });
  return (
    <ApplicantPortal>
      <Crumb current="Notices" />
      <h1 className={styles.h1}>{mission ? `Notices – ${mission.name}` : 'Notices'}</h1>
      <section className={styles.noticePanel} aria-label="Notices">
        {q.data?.length ? (
          <ul className={styles.noticeList}>
            {q.data.map((n) => (
              <NoticeItem key={n.id} date={n.date} title={n.title} body={n.body} important={n.important} />
            ))}
          </ul>
        ) : (
          <p className={styles.noNotices}>{q.isLoading ? 'Loading…' : 'There are no notices right now.'}</p>
        )}
      </section>
    </ApplicantPortal>
  );
}

/** Help & FAQs inside the applicant portal. */
export function HelpFaqs() {
  return (
    <ApplicantPortal>
      <Crumb current="Help & FAQs" />
      <h1 className={styles.h1}>Help & FAQs</h1>
      <Panel>
        <div className={styles.faqs}>
          {FAQS.map(([q, a]) => (
            <details key={q} className={styles.faq}>
              <summary className={styles.faqQ}>{q}</summary>
              <p className={styles.faqA}>{a}</p>
            </details>
          ))}
        </div>
        <h2 className={styles.h2} style={{ marginTop: 22 }}>
          Still need help?
        </h2>
        <p>
          Technical support: <a href="mailto:support-eccss@nic.in">support-eccss[at]nic[dot]in</a>. For questions about a service, contact your
          Mission.
        </p>
      </Panel>
    </ApplicantPortal>
  );
}
