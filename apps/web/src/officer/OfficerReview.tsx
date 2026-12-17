import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { STATUS_LABEL, type OfficerApplicationDetail as Detail, type OfficerDocument } from '@eseva/shared';
import { ApiError, get, post } from '../api/client';
import { fmtSize } from '../apply/types';
import { OfficerPortal } from '../portal/Portals';
import { Button } from '../ui/Button';
import { Checkbox, FormField, Select, Textarea } from '../ui/FormField';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { StatusChip } from '../ui/StatusChip';
import { useToast } from '../ui/Toast';
import { fmtDay } from './OfficerDashboard';
import { PdfViewer } from './PdfViewer';
import styles from './Officer.module.css';

const TABS = ['Details', 'Documents', 'History'] as const;
type Action = 'objection' | 'reject' | 'approve' | 'note';

const fmtWhen = (iso: string, tz: string) =>
  `${new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: tz })}`;

/** Review application `/officer/applications/:id` (PRD §8.4). Opening it sets Under scrutiny [BR-O3-01]. */
export function OfficerReview() {
  const { id } = useParams();
  const qc = useQueryClient();
  // GET also moves ASSIGNED/RESUBMITTED → UNDER_SCRUTINY on the server, so never cache it across officers
  const { data: app, isLoading, error } = useQuery({ queryKey: ['officer', 'app', id], queryFn: () => get<Detail>(`/officer/applications/${id}`), enabled: !!id, staleTime: 0 });
  const [tab, setTab] = useState<(typeof TABS)[number]>('Details');
  const [docId, setDocId] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [compare, setCompare] = useState(false);

  useEffect(() => {
    if (app && !docId && app.documents.length) setDocId(app.documents[0].id);
    if (app) void qc.invalidateQueries({ queryKey: ['officer', 'dashboard'] });
  }, [app, docId, qc]);

  const changed = useMemo(() => {
    if (!app?.previousFormData) return new Set<string>();
    const keys = new Set([...Object.keys(app.formData), ...Object.keys(app.previousFormData)]);
    return new Set([...keys].filter((k) => (app.formData[k] ?? '') !== (app.previousFormData?.[k] ?? '')));
  }, [app]);

  if (isLoading)
    return (
      <OfficerPortal>
        <p role="status">Loading application…</p>
      </OfficerPortal>
    );
  if (error || !app)
    return (
      <OfficerPortal>
        <h1 className={styles.h1}>Application not found</h1>
        <p>It may not be assigned to you.</p>
        <Link to="/officer/applications">Back to the queue</Link>
      </OfficerPortal>
    );

  const doc = app.documents.find((d) => d.id === docId) ?? null;
  const reqName = (d: OfficerDocument) => app.requirements.find((r) => r.id === d.requirementId)?.name ?? 'Document';
  const blocked = app.actions.approve;

  return (
    <OfficerPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/officer/dashboard">Home</Link> <span aria-hidden="true">›</span> <Link to="/officer/applications">Applications</Link> <span aria-hidden="true">›</span>{' '}
        <span aria-current="page">{app.applicationNo}</span>
      </nav>

      <header className={styles.reviewTop}>
        <div>
          <h1 className={styles.h1}>{app.applicationNo}</h1>
          <p className={styles.lead}>
            {app.service.name} · {app.applicant.name} · Received {fmtDay(app.receivedAt)}
            {app.currentVersion > 1 && (
              <>
                {' '}
                · <strong>
                  Version {app.currentVersion} of {app.currentVersion}
                </strong>
              </>
            )}
          </p>
        </div>
        <StatusChip status={app.status} />
      </header>

      <div className={styles.review}>
        <section className={styles.leftPane} aria-label="Application">
          <div role="tablist" aria-label="Application sections" className={styles.tabsInline}>
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`panel-${t}`}
                tabIndex={tab === t ? 0 : -1}
                className={`${styles.tabBtn} ${tab === t ? styles.tabBtnActive : ''}`}
                onClick={() => setTab(t)}
                onKeyDown={(e) => {
                  const i = TABS.indexOf(t);
                  const n = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i + TABS.length - 1) % TABS.length] : null;
                  if (n) {
                    setTab(n);
                    document.getElementById(`tab-${n}`)?.focus();
                  }
                }}
              >
                {t}
                {t === 'Documents' && ` (${app.documents.length})`}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className={styles.tabPanel} tabIndex={0}>
            {tab === 'Details' && (
              <>
                <h2 className={styles.h3}>Applicant</h2>
                <dl className={styles.dl}>
                  <Fact label="Name" value={app.applicant.name} />
                  <Fact label="Passport number" value={app.applicant.passportNo} />
                  <Fact label="Date of birth" value={app.applicant.dob} />
                  <Fact label="Gender" value={app.applicant.gender} />
                  <Fact label="Place of birth" value={app.applicant.placeOfBirth} />
                  <Fact label="Nationality" value={app.applicant.nationality} />
                  <Fact label="Email" value={app.applicant.email} />
                  <Fact label="Mobile" value={app.applicant.mobile} />
                  <Fact label="Father’s name" value={app.applicant.fatherName} />
                  <Fact label="Mother’s name" value={app.applicant.motherName} />
                  <Fact label="Current address" value={app.applicant.currentAddress} wide />
                  <Fact label="Permanent address in India" value={app.applicant.permanentAddressIndia} wide />
                </dl>
                {app.previousFormData && (
                  <div className={styles.compareBar}>
                    <span>
                      {changed.size} field{changed.size === 1 ? '' : 's'} changed since version {app.currentVersion - 1}.
                    </span>
                    <Checkbox label="Compare with previous version" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
                  </div>
                )}
                {app.formSchema.sections.map((s) => (
                  <section key={s.id} aria-labelledby={`sec-${s.id}`}>
                    <h2 id={`sec-${s.id}`} className={styles.h3}>
                      {s.title}
                    </h2>
                    <dl className={styles.dl}>
                      {s.fields.map((f) => {
                        const isChanged = changed.has(f.id);
                        return (
                          <div key={f.id} className={isChanged ? styles.changed : undefined}>
                            <dt>
                              {f.label} {isChanged && <span className={styles.changedTag}>Changed</span>}
                            </dt>
                            <dd>
                              {compare && isChanged ? (
                                <>
                                  <del aria-label={`Previous: ${app.previousFormData?.[f.id] || 'empty'}`}>{app.previousFormData?.[f.id] || '—'}</del> <span aria-hidden="true">→</span>{' '}
                                  <ins aria-label={`Now: ${app.formData[f.id] || 'empty'}`}>{app.formData[f.id] || '—'}</ins>
                                </>
                              ) : (
                                app.formData[f.id] || '—'
                              )}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </section>
                ))}
              </>
            )}

            {tab === 'Documents' && (
              <ul className={styles.docList}>
                {app.requirements.map((r) => {
                  const d = app.documents.find((x) => x.requirementId === r.id);
                  return (
                    <li key={r.id} className={d && d.id === docId ? styles.docActive : undefined}>
                      <div>
                        <strong>{r.name}</strong>
                        {!r.mandatory && <span className={styles.muted}> (optional)</span>}
                        <div className={styles.muted}>{d ? `${d.originalName} · ${fmtSize(d.sizeBytes)} · ${d.pages ?? 1} page${d.pages === 1 ? '' : 's'}` : 'Not provided'}</div>
                      </div>
                      {d && (
                        <div className={styles.docRight}>
                          {app.currentVersion > 1 && <span className={`${styles.docTag} ${styles[`doc_${d.change}`]}`}>{d.change === 'new' ? 'New' : d.change === 'replaced' ? 'Replaced' : 'Unchanged'}</span>}
                          <Button size="sm" variant={d.id === docId ? 'primary' : 'secondary'} onClick={() => setDocId(d.id)} aria-label={`View ${r.name}`} aria-pressed={d.id === docId}>
                            View
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {tab === 'History' && (
              <ol className={styles.timeline}>
                {app.history.map((h, i) => (
                  <li key={i} className={h.kind === 'note' ? styles.tlNote : undefined}>
                    <div className={styles.tlTitle}>
                      {h.label} <span className={styles.muted}>· {h.by}</span>
                    </div>
                    <div className={styles.muted}>{fmtWhen(h.at, app.mission.timezone)} (Mission time)</div>
                    {h.publicRemarks && (
                      <p className={styles.tlRemarks}>
                        <span className={styles.remarkTag}>To applicant</span> {h.publicRemarks}
                      </p>
                    )}
                    {h.internalRemarks && (
                      <p className={`${styles.tlRemarks} ${styles.internal}`}>
                        <span className={styles.remarkTagInternal}>Internal</span> {h.internalRemarks}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        <section className={styles.rightPane} aria-label="Document viewer">
          <FormField label="Document">
            <Select value={docId ?? ''} onChange={(e) => setDocId(e.target.value || null)}>
              {app.documents.length === 0 && <option value="">No documents</option>}
              {app.documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {reqName(d)}
                </option>
              ))}
            </Select>
          </FormField>
          <PdfViewer url={doc ? `/api/v1/files/${doc.fileId}` : null} title={doc ? reqName(doc) : ''} />
        </section>
      </div>

      <div className={styles.actionBar} role="region" aria-label="Decision">
        <button type="button" className={styles.noteLink} onClick={() => setAction('note')}>
          <Icon name="edit" size={16} /> Add internal note
        </button>
        {blocked && (
          <p className={styles.blocked} aria-hidden="true">
            Decision unavailable: {blocked}
          </p>
        )}
        <div className={styles.actionButtons}>
          <ActionButton variant="secondary" icon="warning" reason={app.actions.objection} onClick={() => setAction('objection')}>
            Raise objection
          </ActionButton>
          <ActionButton variant="danger" reason={app.actions.reject} onClick={() => setAction('reject')}>
            Reject
          </ActionButton>
          <ActionButton variant="primary" icon="check" reason={app.actions.approve} onClick={() => setAction('approve')}>
            Approve
          </ActionButton>
        </div>
      </div>

      {action && <ActionDialog app={app} action={action} onClose={() => setAction(null)} />}
    </OfficerPortal>
  );
}

function Fact({ label, value, wide }: { label: string; value: string | null | undefined; wide?: boolean }) {
  return (
    <div className={wide ? styles.wide : undefined}>
      <dt>{label}</dt>
      <dd>{value || '—'}</dd>
    </div>
  );
}

/** Disabled actions stay focusable and explain why [BR-O3-06]. */
function ActionButton({ reason, onClick, children, variant, icon }: { reason: string | null; onClick: () => void; children: string; variant: 'primary' | 'secondary' | 'danger'; icon?: 'warning' | 'check' }) {
  return (
    <Button variant={variant} icon={icon ? <Icon name={icon} size={18} /> : undefined} disabled={!!reason} disabledReason={reason ?? undefined} onClick={onClick}>
      {children}
    </Button>
  );
}

const TITLES: Record<Action, string> = { objection: 'Raise objection', reject: 'Reject application', approve: 'Approve application', note: 'Add internal note' };

function ActionDialog({ app, action, onClose }: { app: Detail; action: Action; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [remarks, setRemarks] = useState('');
  const [internal, setInternal] = useState('');
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<string[]>([]);
  const [docs, setDocs] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const remarksRef = useRef<HTMLTextAreaElement>(null);

  const standard = useQuery({ queryKey: ['officer', 'standard-remarks'], queryFn: () => get<{ id: string; category: string | null; text: string }[]>('/officer/standard-remarks'), enabled: action === 'objection' });
  const reasons = useQuery({ queryKey: ['officer', 'rejection-reasons'], queryFn: () => get<{ code: string; text: string }[]>('/officer/rejection-reasons'), enabled: action === 'reject' });

  const validate = () => {
    const e: Record<string, string> = {};
    if (action === 'objection' && remarks.trim().length < 10) e.remarks = 'Write at least 10 characters for the applicant';
    if (action === 'reject' && !reason) e.reasonCode = 'Choose a reason';
    if (action === 'reject' && remarks.trim().length < 10) e.remarks = 'Write at least 10 characters explaining the decision';
    if (action === 'note' && remarks.trim().length < 2) e.remarks = 'Write the note';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const send = async () => {
    setBusy(true);
    setMessage('');
    try {
      const base = `/officer/applications/${app.id}`;
      if (action === 'note') await post(`${base}/notes`, { text: remarks });
      if (action === 'objection') await post(`${base}/objection`, { remarks, flaggedFields: fields, flaggedDocuments: docs, internalRemarks: internal });
      if (action === 'reject') await post(`${base}/reject`, { reasonCode: reason, remarks, internalRemarks: internal });
      if (action === 'approve') await post(`${base}/approve`, { remarks, internalRemarks: internal });
      await qc.invalidateQueries({ queryKey: ['officer'] });
      if (action === 'note') {
        toast('Internal note added');
        onClose();
        return;
      }
      const done = { objection: 'Objection sent to the applicant', reject: 'Application rejected', approve: 'Application approved – acknowledgement receipt emailed' }[action];
      toast(`${app.applicationNo}: ${done}`);
      navigate('/officer/applications?tab=new', { state: { done: `${app.applicationNo}: ${done}`, next: app.nextInQueue } });
    } catch (e) {
      setConfirming(false);
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors ?? {});
        setMessage(e.message);
      } else setMessage('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const primary = { objection: 'Send objection', reject: 'Reject application', approve: 'Approve', note: 'Save note' }[action];
  const confirmText = {
    objection: `Send this objection to ${app.applicant.name}? They will be emailed your remarks to the applicant. Internal remarks are never shown to them.`,
    reject: `Reject ${app.applicationNo}? Rejection is final. The applicant must submit a fresh application.`,
    approve: `Approve ${app.applicationNo}? An acknowledgement receipt with a QR code is emailed to ${app.applicant.name}, who can then book an appointment.`,
    note: '',
  }[action];

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <Modal
      open
      wide={action === 'objection'}
      title={confirming ? `Confirm: ${TITLES[action].toLowerCase()}` : TITLES[action]}
      tone={action === 'reject' ? 'danger' : action === 'objection' ? 'warning' : 'default'}
      onClose={onClose}
      footer={
        confirming ? (
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Back
            </Button>
            <Button variant={action === 'reject' ? 'danger' : 'primary'} onClick={() => void send()} disabled={busy}>
              {busy ? 'Please wait…' : `Yes, ${primary.toLowerCase()}`}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant={action === 'reject' ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() => {
                if (!validate()) return;
                if (action === 'note') void send();
                else setConfirming(true);
              }}
            >
              {primary}
            </Button>
          </>
        )
      }
    >
      {message && (
        <p className={styles.formError} role="alert">
          {message}
        </p>
      )}
      {confirming ? (
        <p>{confirmText}</p>
      ) : (
        <div className={styles.dialogStack}>
          <p className={styles.muted}>
            {app.applicationNo} · {app.service.name} · {app.applicant.name}
          </p>

          {action === 'reject' && (
            <>
              <p className={styles.warnText} role="note">
                <Icon name="alert" size={18} /> Rejection is final. The applicant must submit a fresh application.
              </p>
              <FormField label="Rejection reason" required error={errors.reasonCode}>
                <Select value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">Choose a reason</option>
                  {(reasons.data ?? []).map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.text}
                    </option>
                  ))}
                </Select>
              </FormField>
            </>
          )}

          {action === 'objection' && (standard.data?.length ?? 0) > 0 && (
            <FormField label="Standard remarks" hint="Choosing one adds it to your remarks">
              <Select
                value=""
                onChange={(e) => {
                  const t = e.target.value;
                  if (!t) return;
                  setRemarks((r) => (r.trim() ? `${r.trim()}\n${t}` : t));
                  remarksRef.current?.focus();
                }}
              >
                <option value="">Insert a standard remark…</option>
                {standard.data!.map((s) => (
                  <option key={s.id} value={s.text}>
                    {s.text}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <FormField
            label={action === 'note' ? 'Note (Mission only)' : 'Remarks to the applicant'}
            required={action !== 'approve'}
            hint={action === 'note' ? 'Never shown to the applicant' : action === 'approve' ? 'Optional' : 'The applicant sees exactly this text'}
            error={errors.remarks}
            count={{ value: remarks.length, max: 1000 }}
          >
            <Textarea ref={remarksRef} rows={4} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </FormField>

          {action === 'objection' && (
            <fieldset className={styles.flagSet}>
              <legend>Flag what needs correction (optional)</legend>
              <p className={styles.muted}>Ticked items are highlighted for the applicant.</p>
              <div className={styles.flagGrid}>
                <div>
                  <h3 className={styles.h4}>Documents</h3>
                  {app.requirements.map((r) => (
                    <Checkbox key={r.code} label={r.name} checked={docs.includes(r.code)} onChange={() => toggle(docs, setDocs, r.code)} />
                  ))}
                </div>
                <div>
                  {app.formSchema.sections.map((s) => (
                    <div key={s.id}>
                      <h3 className={styles.h4}>{s.title}</h3>
                      {s.fields.map((f) => (
                        <Checkbox key={f.id} label={f.label} checked={fields.includes(f.id)} onChange={() => toggle(fields, setFields, f.id)} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </fieldset>
          )}

          {action === 'approve' && (
            <dl className={styles.dl}>
              <Fact label="Status now" value={STATUS_LABEL[app.status]} />
              <Fact label="Documents" value={`${app.documents.length} uploaded`} />
            </dl>
          )}

          {action !== 'note' && (
            <FormField label="Internal remarks (Mission only)" hint="Optional. Never shown to the applicant">
              <Textarea rows={2} maxLength={1000} value={internal} onChange={(e) => setInternal(e.target.value)} />
            </FormField>
          )}
        </div>
      )}
    </Modal>
  );
}
