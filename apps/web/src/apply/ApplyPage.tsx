import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApplicationDetail, FormData } from '@eseva/shared';
import { ApiError, get, post, put } from '../api/client';
import { ErrorSummary } from '../forms/FormKit';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { Checkbox } from '../ui/FormField';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { StatusChip } from '../ui/StatusChip';
import { Stepper, type StepState } from '../ui/Stepper';
import { useToast } from '../ui/Toast';
import { DocumentViewer, Documents } from './Documents';
import { DynamicForm } from './DynamicForm';
import { StepService } from './StepService';
import { fmtSize, type MissionServiceInfo } from './types';
import styles from './Apply.module.css';

const STEPS = ['Mission & service', 'Application form', 'Documents', 'Review & declaration', 'Submitted'] as const;

export const useApplication = (id: string | undefined) =>
  useQuery({ queryKey: ['application', id], queryFn: () => get<ApplicationDetail>(`/applications/${id}`), enabled: !!id });

function Frame({ step, title, children, appNo }: { step: number; title?: string; children: React.ReactNode; appNo?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const state = (i: number): StepState => (i < step ? 'done' : i === step ? 'current' : 'pending');
  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Apply for a Service</span>
      </nav>
      <div className={styles.titleRow}>
        <h1 className={styles.h1}>Apply for a Service</h1>
        {appNo && (
          <span className={styles.appNoBadge}>
            Application <strong>{appNo}</strong>
          </span>
        )}
      </div>
      <Stepper label="Application steps" steps={STEPS.map((label, i) => ({ label, state: state(i) }))} />
      <Panel aria-labelledby="step-heading">
        <h2 id="step-heading" ref={heading} tabIndex={-1} className={styles.h2}>
          Step {step + 1} of 5: {title ?? STEPS[step]}
        </h2>
        {children}
      </Panel>
    </ApplicantPortal>
  );
}

/** New application `/apply` – steps 1 and 2 until the first save creates the draft (PRD §7.8). */
export function ApplyNew() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [info, setInfo] = useState<MissionServiceInfo | null>(null);
  const who = useQuery({ queryKey: ['applicant-data'], queryFn: () => get<Pick<ApplicationDetail, 'applicant' | 'prefill'>>('/applications/applicant-data') });

  if (!info) {
    return (
      <Frame step={0}>
        <StepService initialMissionServiceId={params.get('missionService')} onContinue={setInfo} />
      </Frame>
    );
  }

  /** The first save creates the draft and its number [BR-A4-07]. */
  const create = async (data: FormData) => {
    const created = await post<{ id: string; applicationNo: string }>('/applications', { missionServiceId: info.id, formData: data });
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
    return created;
  };

  return (
    <Frame step={1} title={`Application form – ${info.service.name}`}>
      <p className={styles.muted}>
        {info.mission.name} · Your application number is created when you first save.
      </p>
      <DynamicForm
        schema={info.formSchema?.schema ?? { sections: [] }}
        initial={{}}
        applicant={who.data?.applicant ?? null}
        prefill={who.data?.prefill ?? null}
        canAutosave={false}
        onSaveDraft={async (data) => {
          const c = await create(data);
          navigate(`/apply/${c.id}?step=2&new=1`, { replace: true });
        }}
        onContinue={async (data) => {
          const c = await create(data);
          try {
            await put(`/applications/${c.id}/form`, { formData: data, complete: true });
            navigate(`/apply/${c.id}?step=3`, { replace: true });
          } catch {
            // The draft exists now – continue on it so a second draft is never created
            navigate(`/apply/${c.id}?step=2&new=1`, { replace: true });
          }
        }}
      />
      <p className={styles.note}>
        <Button variant="secondary" size="sm" onClick={() => setInfo(null)}>
          ← Back to Mission & service
        </Button>
      </p>
    </Frame>
  );
}

/** Existing draft `/apply/:id?step=2|3|4` (PRD §7.8); also step 5 after submitting. */
export function ApplyDraft() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: app, isLoading, error, refetch } = useApplication(id);
  const step = Math.min(5, Math.max(2, Number(params.get('step')) || 2));
  const go = (s: number) => setParams({ step: String(s) }, { replace: false });

  useEffect(() => {
    if (params.get('new')) toast(`Draft saved as ${app?.applicationNo ?? 'a new application'}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading) return <ApplicantPortal><p role="status">Loading your application…</p></ApplicantPortal>;
  if (error || !app)
    return (
      <ApplicantPortal>
        <h1 className={styles.h1}>Application not found</h1>
        <p>
          <Link to="/applications">Back to My Applications</Link>
        </p>
      </ApplicantPortal>
    );
  if (!app.editable && step < 5) {
    return (
      <ApplicantPortal>
        <h1 className={styles.h1}>{app.applicationNo}</h1>
        <p>This application has been submitted and can no longer be edited.</p>
        <ButtonLink to={`/applications/${app.id}`}>View application</ButtonLink>
      </ApplicantPortal>
    );
  }

  const reload = async () => {
    await refetch();
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  if (step === 2)
    return (
      <Frame step={1} title={`Application form – ${app.service.name}`} appNo={app.applicationNo}>
        <DynamicForm
          schema={app.formSchema}
          initial={app.formData}
          applicant={app.applicant}
          prefill={app.prefill}
          canAutosave
          onSaveDraft={async (data) => {
            await put(`/applications/${app.id}/form`, { formData: data });
            await reload();
          }}
          onContinue={async (data) => {
            await put(`/applications/${app.id}/form`, { formData: data, complete: true });
            await reload();
            go(3);
          }}
        />
      </Frame>
    );

  if (step === 3) {
    const missing = app.requirements.filter((r) => r.mandatory && !app.documents.some((d) => d.requirementId === r.id)).length;
    return (
      <Frame step={2} appNo={app.applicationNo}>
        <Documents applicationId={app.id} requirements={app.requirements} documents={app.documents} onChange={reload} />
        <div className={styles.actionsBetween}>
          <Button variant="secondary" onClick={() => go(2)}>
            ← Back to form
          </Button>
          <Button onClick={() => go(4)} disabled={missing > 0} disabledReason={missing ? `Upload the ${missing} remaining mandatory document${missing === 1 ? '' : 's'} first` : undefined}>
            Continue to review
          </Button>
        </div>
      </Frame>
    );
  }

  if (step === 4) return <Review app={app} go={go} onSubmitted={reload} />;
  return <Submitted app={app} />;
}

/** Step 4 – Review & declaration [BR-A5-01..05]. */
function Review({ app, go, onSubmitted }: { app: ApplicationDetail; go: (s: number) => void; onSubmitted: () => Promise<void> }) {
  const [declared, setDeclared] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [viewing, setViewing] = useState<ApplicationDetail['documents'][number] | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  const submit = async () => {
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      await post(`/applications/${app.id}/submit`, { declaration: true });
      setConfirm(false);
      await onSubmitted();
      go(5);
    } catch (e) {
      setConfirm(false);
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors ?? {});
        setMessage(e.message);
      }
      window.setTimeout(() => summaryRef.current?.focus(), 0);
    } finally {
      setBusy(false);
    }
  };

  const labels = Object.fromEntries([
    ...app.formSchema.sections.flatMap((s) => s.fields.map((f) => [f.id, f.label])),
    ...app.requirements.map((r) => [`doc:${r.code}`, 'Document']),
    ['declaration', 'Declaration'],
  ]);

  return (
    <Frame step={3} appNo={app.applicationNo}>
      {(message || Object.keys(errors).length > 0) && <ErrorSummary ref={summaryRef} errors={errors} labels={labels} message={message} />}
      <div className={styles.stack}>
        <ReviewSection title="Mission & service">
          <dl className={styles.facts}>
            <div>
              <dt>Service</dt>
              <dd>{app.service.name}</dd>
            </div>
            <div>
              <dt>Mission</dt>
              <dd>
                {app.mission.name}, {app.mission.address}
              </dd>
            </div>
          </dl>
        </ReviewSection>
        <ReviewSection title="Applicant" editLabel="Edit profile" editHref="/profile">
          <dl className={styles.facts}>
            <div>
              <dt>Name</dt>
              <dd>{app.applicant.name}</dd>
            </div>
            <div>
              <dt>Passport number</dt>
              <dd>{app.applicant.passportNo}</dd>
            </div>
            <div>
              <dt>Date of birth</dt>
              <dd>{app.applicant.dob}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{app.applicant.email}</dd>
            </div>
          </dl>
        </ReviewSection>
        {app.formSchema.sections.map((s) => (
          <ReviewSection key={s.id} title={s.title} onEdit={() => go(2)}>
            <dl className={styles.facts}>
              {s.fields.map((f) => (
                <div key={f.id}>
                  <dt>{f.label}</dt>
                  <dd>{app.formData[f.id] || '—'}</dd>
                </div>
              ))}
            </dl>
          </ReviewSection>
        ))}
        <ReviewSection title={`Documents (${app.documents.length})`} onEdit={() => go(3)}>
          <ul className={styles.reviewDocs}>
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
        </ReviewSection>

        <div className={styles.feeBox}>
          <strong>
            Fee: {app.fee.currency} {app.fee.amount}
          </strong>
          , payable at the consulate after approval. The fee in force on the date you submit will apply.
        </div>

        <Checkbox
          id="f-declaration"
          checked={declared}
          onChange={(e) => setDeclared(e.target.checked)}
          error={errors.declaration}
          label={
            <>
              I declare that the information given is true and complete, the documents uploaded are genuine, and my passport and the parents’ passports
              are valid. I understand that false information may lead to rejection. <span aria-hidden="true" style={{ color: 'var(--error-text)' }}>*</span>
            </>
          }
          aria-required="true"
        />
        <div className={styles.actionsBetween}>
          <Button variant="secondary" onClick={() => go(3)}>
            ← Back to documents
          </Button>
          <Button
            onClick={() => (declared ? setConfirm(true) : (setErrors({ declaration: 'Tick the declaration to submit.' }), window.setTimeout(() => summaryRef.current?.focus(), 0)))}
          >
            Submit to Mission
          </Button>
        </div>
      </div>

      <Modal
        open={confirm}
        title="Submit to the Mission?"
        onClose={() => setConfirm(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              {busy ? 'Submitting…' : 'Submit'}
            </Button>
          </>
        }
      >
        <p>
          Submit <strong>{app.applicationNo}</strong> to {app.mission.name}? You cannot edit it after submitting unless the Mission raises an objection.
        </p>
      </Modal>
      <DocumentViewer doc={viewing} onClose={() => setViewing(null)} />
    </Frame>
  );
}

function ReviewSection({ title, children, onEdit, editHref, editLabel = 'Edit' }: { title: string; children: React.ReactNode; onEdit?: () => void; editHref?: string; editLabel?: string }) {
  return (
    <details open className={styles.reviewSection}>
      <summary className={styles.reviewSummary}>
        <span className={styles.reviewTitle}>{title}</span>
      </summary>
      <div className={styles.reviewBody}>
        {children}
        {(onEdit || editHref) && (
          <div className={styles.reviewEdit}>
            {onEdit ? (
              <Button size="sm" variant="secondary" icon={<Icon name="edit" size={16} />} onClick={onEdit}>
                {editLabel}
                <span className="sr-only"> {title.toLowerCase()}</span>
              </Button>
            ) : (
              <a href={editHref} target="_blank" rel="noopener noreferrer">
                {editLabel}
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

/** Step 5 – Submitted (PRD §7.8). */
function Submitted({ app }: { app: ApplicationDetail }) {
  const toast = useToast();
  const when = app.submittedAt ? new Date(app.submittedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <Frame step={4} appNo={app.applicationNo}>
      <div className={styles.success} role="status">
        <span className={styles.successIcon} aria-hidden="true">
          <Icon name="check" size={32} strokeWidth={3} />
        </span>
        <div>
          <p className={styles.successTitle}>Application submitted</p>
          <p className={styles.bigNo}>
            {app.applicationNo}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigator.clipboard?.writeText(app.applicationNo).then(() => toast('Application number copied'))}
            >
              Copy<span className="sr-only"> application number</span>
            </Button>
          </p>
          <dl className={styles.facts}>
            <div>
              <dt>Mission</dt>
              <dd>{app.mission.name}</dd>
            </div>
            <div>
              <dt>Service</dt>
              <dd>{app.service.name}</dd>
            </div>
            <div>
              <dt>Submitted</dt>
              <dd>{when}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusChip status={app.status} />
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <h3 className={styles.h3}>What happens next</h3>
      <ol className={styles.nextList}>
        <li>Your application is assigned to a consular officer at the Mission.</li>
        <li>The officer checks your form and documents.</li>
        <li>If anything needs correcting, you will get an email and can respond online.</li>
        <li>After approval, book an appointment and visit the Mission with your original documents and the fee.</li>
      </ol>
      <p className={styles.muted}>We have sent a confirmation to {app.applicant.email}.</p>
      <div className={styles.actions} style={{ justifyContent: 'flex-start' }}>
        <ButtonLink to="/dashboard">Go to dashboard</ButtonLink>
        <ButtonLink to={`/applications/${app.id}`} variant="secondary">
          View application
        </ButtonLink>
        <a className={styles.downloadLink} href={`/api/v1/applications/${app.id}/pdf`}>
          <Icon name="download" size={18} /> Download application (PDF)
        </a>
      </div>
    </Frame>
  );
}
