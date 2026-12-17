import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApplicationDetail } from '@eseva/shared';
import { ApiError, get, post, put } from '../api/client';
import { ErrorSummary } from '../forms/FormKit';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { Checkbox } from '../ui/FormField';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { Stepper, type StepState } from '../ui/Stepper';
import { useToast } from '../ui/Toast';
import { Documents } from './Documents';
import { DynamicForm } from './DynamicForm';
import styles from './Apply.module.css';

const STEPS = ['Correct the form', 'Documents', 'Review & resubmit'] as const;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/**
 * Respond to objection `/applications/:id/respond` (PRD §7.11): the officer's remarks and flagged items on top,
 * the wizard's form and documents steps in edit mode (Mission & service locked), then review and resubmit.
 */
export function Respond() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  // The working copy (response being prepared) and what the Mission has now, to show what changed
  const working = useQuery({ queryKey: ['application', id, 'working'], queryFn: () => get<ApplicationDetail>(`/applications/${id}?working=1`), enabled: !!id });
  const sent = useQuery({ queryKey: ['application', id], queryFn: () => get<ApplicationDetail>(`/applications/${id}`), enabled: !!id });
  const step = Math.min(4, Math.max(2, Number(params.get('step')) || 2));
  const go = (s: number) => setParams({ step: String(s) });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [step]);

  const app = working.data;
  if (working.isLoading)
    return (
      <ApplicantPortal>
        <p role="status">Loading your application…</p>
      </ApplicantPortal>
    );
  if (!app)
    return (
      <ApplicantPortal>
        <h1 className={styles.h1}>Application not found</h1>
        <Link to="/applications">Back to My Applications</Link>
      </ApplicantPortal>
    );
  if (app.status !== 'OBJECTION_RAISED' || !app.objection)
    return (
      <ApplicantPortal>
        <h1 className={styles.h1}>{app.applicationNo}</h1>
        <p>There is no open objection on this application, so there is nothing to respond to.</p>
        <ButtonLink to={`/applications/${app.id}`}>View application</ButtonLink>
      </ApplicantPortal>
    );

  const reload = async () => {
    await working.refetch();
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const o = app.objection;
  const fieldLabel = (fid: string) => app.formSchema.sections.flatMap((s) => s.fields).find((f) => f.id === fid)?.label ?? fid;
  const docName = (code: string) => app.requirements.find((r) => r.code === code)?.name ?? code;
  const state = (i: number): StepState => (i + 2 < step ? 'done' : i + 2 === step ? 'current' : 'pending');

  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <Link to="/applications">My Applications</Link> <span aria-hidden="true">›</span>{' '}
        <Link to={`/applications/${app.id}`}>{app.applicationNo}</Link> <span aria-hidden="true">›</span> <span aria-current="page">Respond to objection</span>
      </nav>
      <div className={styles.titleRow}>
        <h1 className={styles.h1}>Respond to objection</h1>
        <span className={styles.appNoBadge}>
          Application <strong>{app.applicationNo}</strong>
        </span>
      </div>

      <div className={styles.objection} role="note" aria-labelledby="objection-title">
        <Icon name="alert" size={22} />
        <div>
          <p id="objection-title" style={{ margin: 0 }}>
            <strong>Objection raised on {fmtDay(o.raisedAt)} by the consular officer</strong>
          </p>
          <p style={{ margin: '6px 0 0' }}>“{o.remarks}”</p>
          {(o.flaggedFields.length > 0 || o.flaggedDocuments.length > 0) && (
            <>
              <p style={{ margin: '8px 0 4px' }}>Please correct:</p>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {o.flaggedFields.map((f) => (
                  <li key={f}>{fieldLabel(f)}</li>
                ))}
                {o.flaggedDocuments.map((d) => (
                  <li key={d}>{docName(d)} (document)</li>
                ))}
              </ul>
            </>
          )}
          <p style={{ margin: '8px 0 0' }} className={styles.muted}>
            {app.service.name} · {app.mission.name} (cannot be changed)
          </p>
        </div>
      </div>

      <Stepper label="Response steps" steps={STEPS.map((label, i) => ({ label, state: state(i) }))} />
      <Panel aria-labelledby="step-heading">
        <h2 id="step-heading" ref={heading} tabIndex={-1} className={styles.h2}>
          Step {step - 1} of 3: {STEPS[step - 2]}
        </h2>

        {step === 2 && (
          <DynamicForm
            schema={app.formSchema}
            initial={app.formData}
            applicant={app.applicant}
            prefill={app.prefill}
            flaggedFields={o.flaggedFields}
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
        )}

        {step === 3 && (
          <>
            <Documents applicationId={app.id} requirements={app.requirements} documents={app.documents} flaggedDocuments={o.flaggedDocuments} respond onChange={reload} />
            <div className={styles.actionsBetween}>
              <Button variant="secondary" onClick={() => go(2)}>
                ← Back to form
              </Button>
              <Button onClick={() => go(4)}>Continue to review</Button>
            </div>
          </>
        )}

        {step === 4 && <ReviewResponse app={app} sent={sent.data} go={go} />}
      </Panel>
    </ApplicantPortal>
  );
}

function ReviewResponse({ app, sent, go }: { app: ApplicationDetail; sent: ApplicationDetail | undefined; go: (s: number) => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [declared, setDeclared] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const summaryRef = useRef<HTMLDivElement>(null);

  const fields = app.formSchema.sections.flatMap((s) => s.fields);
  const changedFields = useMemo(() => (sent ? fields.filter((f) => (app.formData[f.id] ?? '') !== (sent.formData[f.id] ?? '')) : []), [app, sent, fields]);
  const replacedDocs = app.documents.filter((d) => d.pending);
  const changed = app.response?.changed ?? false;
  const labels = Object.fromEntries([...fields.map((f) => [f.id, f.label]), ...app.requirements.map((r) => [`doc:${r.code}`, r.name]), ['declaration', 'Declaration']]);

  const fail = (e: unknown) => {
    if (e instanceof ApiError) {
      setErrors(e.fieldErrors ?? {});
      setMessage(e.message);
    } else setMessage('Something went wrong. Please try again.');
    window.setTimeout(() => summaryRef.current?.focus(), 0);
  };

  const resubmit = async () => {
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      await post(`/applications/${app.id}/resubmit`, { declaration: true });
      setConfirm(false);
      await qc.invalidateQueries({ queryKey: ['application', app.id] });
      await qc.invalidateQueries({ queryKey: ['applications'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast(`${app.applicationNo} resubmitted to ${app.mission.name}`);
      navigate(`/applications/${app.id}`);
    } catch (e) {
      setConfirm(false);
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.stack}>
      {(message || Object.keys(errors).length > 0) && <ErrorSummary ref={summaryRef} errors={errors} labels={labels} message={message} />}

      <section aria-labelledby="changes-title">
        <h3 id="changes-title" className={styles.h3}>
          What you changed
        </h3>
        {!changed ? (
          <p className={styles.muted}>Nothing yet. Correct the form or replace the documents the officer asked for, then come back here.</p>
        ) : (
          <ul className={styles.changeList}>
            {changedFields.map((f) => (
              <li key={f.id}>
                <strong>{f.label}:</strong> <del>{sent?.formData[f.id] || 'empty'}</del> <span aria-hidden="true">→</span>
                <span className="sr-only">changed to</span> <ins>{app.formData[f.id] || 'empty'}</ins>
              </li>
            ))}
            {replacedDocs.map((d) => (
              <li key={d.id}>
                <strong>{app.requirements.find((r) => r.id === d.requirementId)?.name}:</strong> replaced with {d.originalName}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Checkbox
        id="f-declaration"
        checked={declared}
        onChange={(e) => setDeclared(e.target.checked)}
        error={errors.declaration}
        label={
          <>
            I declare that the corrected information is true and complete and the documents uploaded are genuine.{' '}
            <span aria-hidden="true" style={{ color: 'var(--error-text)' }}>
              *
            </span>
          </>
        }
        aria-required="true"
      />

      <div className={styles.actionsBetween}>
        <Button variant="secondary" onClick={() => go(3)}>
          ← Back to documents
        </Button>
        <Button
          disabled={!changed}
          disabledReason={!changed ? 'You haven’t changed anything since the objection.' : undefined}
          onClick={() => {
            if (!declared) {
              setErrors({ declaration: 'Tick the declaration to resubmit.' });
              setMessage('');
              window.setTimeout(() => summaryRef.current?.focus(), 0);
            } else setConfirm(true);
          }}
          aria-label={`Resubmit to Mission: ${app.applicationNo}`}
        >
          Resubmit to Mission
        </Button>
      </div>
      {!changed && (
        <p className={styles.muted} role="note">
          You haven’t changed anything since the objection.
        </p>
      )}

      <Modal
        open={confirm}
        title="Resubmit to the Mission?"
        onClose={() => setConfirm(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button onClick={() => void resubmit()} disabled={busy}>
              {busy ? 'Resubmitting…' : 'Resubmit'}
            </Button>
          </>
        }
      >
        <p>
          Send your corrections for <strong>{app.applicationNo}</strong> to {app.mission.name}? They go back to the same consular officer. You cannot edit the
          application again unless the officer raises another objection.
        </p>
      </Modal>
    </div>
  );
}
