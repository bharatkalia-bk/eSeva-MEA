import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ApplicationDetail as Detail } from '@eseva/shared';
import { useApplication } from '../apply/ApplyPage';
import { DocumentViewer } from '../apply/Documents';
import { fmtSize } from '../apply/types';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { ButtonLink } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { StatusChip } from '../ui/StatusChip';
import styles from './Applications.module.css';

const TABS = ['Details', 'Documents', 'Receipts'] as const;

/** Application detail `/applications/:id` (PRD §7.10): header, timeline with public remarks, details / documents / receipts. */
export function ApplicationDetail() {
  const { id } = useParams();
  const { data: app, isLoading, error } = useApplication(id);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Details');
  const [viewing, setViewing] = useState<Detail['documents'][number] | null>(null);

  if (isLoading)
    return (
      <ApplicantPortal>
        <p role="status">Loading…</p>
      </ApplicantPortal>
    );
  if (error || !app)
    return (
      <ApplicantPortal>
        <h1 className={styles.h1}>Application not found</h1>
        <Link to="/applications">Back to My Applications</Link>
      </ApplicantPortal>
    );

  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <Link to="/applications">My Applications</Link> <span aria-hidden="true">›</span>{' '}
        <span aria-current="page">{app.applicationNo}</span>
      </nav>

      <div className={styles.detailHead}>
        <div>
          <h1 className={styles.h1}>{app.applicationNo}</h1>
          <p className={styles.sub}>
            {app.service.name} · {app.mission.name}
          </p>
          <StatusChip status={app.status} />
        </div>
        <div className={styles.headActions}>
          <PrimaryAction app={app} />
          <a className={styles.downloadLink} href={`/api/v1/applications/${app.id}/pdf`}>
            <Icon name="download" size={18} /> Download application (PDF)
          </a>
        </div>
      </div>

      {app.status === 'REJECTED' && (
        <div className={styles.rejected} role="note">
          <Icon name="crossCircle" size={20} />
          <div>
            <strong>Your application was rejected.</strong> {app.timeline.at(-1)?.remarks ? <>Reason: “{app.timeline.at(-1)?.remarks}”. </> : null}Rejection is final. You can submit a fresh
            application with the corrected details. <Link to="/apply">Apply again</Link>
          </div>
        </div>
      )}
      {app.status === 'APPROVED' && (
        <div className={styles.approved} role="note">
          <Icon name="shieldCheck" size={20} />
          <div>
            <strong>Approved.</strong> Your acknowledgement receipt is under Receipts and was emailed to you. Book an appointment to visit the Mission with your original documents and the fee.
          </div>
        </div>
      )}
      {app.appointment && (
        <div className={styles.approved} role="note">
          <Icon name="calendar" size={20} />
          <div>
            <strong>Appointment: {app.appointment.label}</strong> at {app.appointment.mission.name}, {app.appointment.mission.address}.{' '}
            <Link to={`/applications/${app.id}/book`}>Manage appointment</Link>
          </div>
        </div>
      )}
      {app.objection && (
        <div className={styles.objection} role="note">
          <Icon name="alert" size={20} />
          <div>
            <strong>Objection raised on {new Date(app.objection.raisedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}:</strong>{' '}
            “{app.objection.remarks}”
          </div>
        </div>
      )}

      <div className={styles.detailGrid}>
        <Panel aria-labelledby="timeline-title">
          <h2 id="timeline-title" className={styles.h2}>
            Timeline
          </h2>
          <ol className={styles.timeline}>
            {app.timeline.length === 0 && <li className={styles.muted}>Not submitted yet.</li>}
            {app.timeline.map((t, i) => {
              const local = new Date(t.at);
              const missionTime = local.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: app.mission.timezone, timeZoneName: 'short' });
              return (
                <li key={i} className={styles.tlItem}>
                  <span aria-hidden="true" className={styles.tlDot} />
                  <div>
                    <div className={styles.tlTitle}>{t.label}</div>
                    <div className={styles.muted}>
                      <time dateTime={t.at} title={`Mission time: ${missionTime}`}>
                        {local.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </time>{' '}
                      · {t.by}
                      <span className="sr-only"> (Mission time {missionTime})</span>
                    </div>
                    {t.remarks && <p className={styles.tlRemarks}>“{t.remarks}”</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </Panel>

        <Panel>
          <div role="tablist" aria-label="Application" className={styles.tabsInline}>
            {TABS.map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                id={`tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`panel-${t}`}
                tabIndex={tab === t ? 0 : -1}
                className={`${styles.tabBtn} ${tab === t ? styles.tabBtnActive : ''}`}
                onClick={() => setTab(t)}
                onKeyDown={(e) => {
                  const i = TABS.indexOf(t);
                  const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i + TABS.length - 1) % TABS.length] : null;
                  if (next) {
                    setTab(next);
                    document.getElementById(`tab-${next}`)?.focus();
                  }
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0} className={styles.tabPanel}>
            {tab === 'Details' &&
              app.formSchema.sections.map((s) => (
                <section key={s.id} className={styles.detailSection} aria-label={s.title}>
                  <h3 className={styles.h3}>{s.title}</h3>
                  <dl className={styles.dl}>
                    {s.fields.map((f) => (
                      <div key={f.id}>
                        <dt>{f.label}</dt>
                        <dd>{app.formData[f.id] || '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            {tab === 'Documents' && (
              <ul className={styles.docList}>
                {app.requirements.map((r) => {
                  const d = app.documents.find((x) => x.requirementId === r.id);
                  return (
                    <li key={r.id}>
                      <span>{r.name}</span>
                      {d ? (
                        <button type="button" className={styles.linkBtn} onClick={() => setViewing(d)}>
                          View {d.originalName} ({fmtSize(d.sizeBytes)})
                        </button>
                      ) : (
                        <span className={styles.muted}>{r.mandatory ? 'Missing' : 'Not provided'}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {tab === 'Receipts' &&
              (app.receipts.length === 0 ? (
                <p className={styles.muted}>Receipts appear here after the Mission approves your application and when you book an appointment.</p>
              ) : (
                <ul className={styles.docList}>
                  {app.receipts.map((r) => (
                    <li key={r.id}>
                      <span>
                        {r.type === 'ACKNOWLEDGEMENT' ? 'Acknowledgement receipt' : 'Appointment receipt'} · {new Date(r.issuedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                        {r.status !== 'VALID' && <span className={styles.muted}> ({r.status.toLowerCase()})</span>}
                      </span>
                      {(
                        <a href={`/api/v1/receipts/${r.id}/download`}>
                          Download (PDF)<span className="sr-only"> {r.type.toLowerCase()} receipt</span>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </Panel>
      </div>
      <DocumentViewer doc={viewing} onClose={() => setViewing(null)} />
    </ApplicantPortal>
  );
}

function PrimaryAction({ app }: { app: Detail }) {
  if (app.status === 'SAVED') return <ButtonLink to={`/apply/${app.id}`}>Continue application</ButtonLink>;
  if (app.status === 'OBJECTION_RAISED') return <ButtonLink to={`/applications/${app.id}/respond`}>Respond to objection</ButtonLink>;
  if (app.status === 'APPROVED') return <ButtonLink to={`/applications/${app.id}/book`}>Book appointment</ButtonLink>;
  if (app.status === 'APPOINTMENT_BOOKED') return <ButtonLink to={`/applications/${app.id}/book`} variant="secondary">Manage appointment</ButtonLink>;
  return null;
}
