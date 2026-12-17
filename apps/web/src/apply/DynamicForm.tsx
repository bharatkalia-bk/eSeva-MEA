import { useCallback, useEffect, useRef, useState } from 'react';
import { isRequired, resolveOptions, validateForm, type ApplicationDetail, type FormData, type FormFieldDef, type FormSchema } from '@eseva/shared';
import { ApiError } from '../api/client';
import { ErrorSummary, fieldId } from '../forms/FormKit';
import { DateInput } from '../pages/auth/AuthShell';
import { Button } from '../ui/Button';
import { FormField, Input, Select, Textarea } from '../ui/FormField';
import { Icon } from '../ui/Icon';
import { useToast } from '../ui/Toast';
import styles from './Apply.module.css';

type Props = {
  schema: FormSchema;
  initial: FormData;
  applicant: ApplicationDetail['applicant'] | null;
  prefill: ApplicationDetail['prefill'] | null;
  /** Saves without requiring every field; returns when stored */
  onSaveDraft: (data: FormData) => Promise<void>;
  /** Saves with full validation and moves on */
  onContinue: (data: FormData) => Promise<void>;
  /** Draft exists, so autosave can run */
  canAutosave: boolean;
  flaggedFields?: string[];
  objectionRemarks?: string;
};

const AUTOSAVE_MS = 60_000;

/**
 * Step 2 – Application form rendered from ServiceFormSchema (PRD §7.8, §9.3). Client checks use the same
 * shared validator as the API. Autosaves every 60 s while editing ("Draft saved").
 */
export function DynamicForm({ schema, initial, applicant, prefill, onSaveDraft, onContinue, canAutosave, flaggedFields = [], objectionRemarks }: Props) {
  const toast = useToast();
  const [data, setData] = useState<FormData>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState<'draft' | 'continue' | null>(null);
  const [parent, setParent] = useState<'father' | 'mother' | 'neither' | ''>('');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const dirty = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick) summaryRef.current?.focus();
  }, [focusTick]);

  const set = (id: string, v: string) => {
    dirty.current = true;
    setData((d) => ({ ...d, [id]: v }));
    if (errors[id]) setErrors((e) => ({ ...e, [id]: '' }));
  };

  const labels = Object.fromEntries(schema.sections.flatMap((s) => s.fields.map((f) => [f.id, f.label])));

  const run = useCallback(
    async (kind: 'draft' | 'continue') => {
      const errs = validateForm(schema, data, { partial: kind === 'draft' });
      setFormError('');
      if (Object.keys(errs).length) {
        setErrors(errs);
        setFocusTick((t) => t + 1);
        return;
      }
      setBusy(kind);
      try {
        if (kind === 'draft') {
          await onSaveDraft(data);
          setSavedAt(new Date());
          toast('Draft saved');
        } else await onContinue(data);
        dirty.current = false;
        setErrors({});
      } catch (e) {
        if (e instanceof ApiError && e.fieldErrors) setErrors(e.fieldErrors);
        setFormError(e instanceof ApiError ? e.message : 'The form could not be saved. Check your connection and try again.');
        setFocusTick((t) => t + 1);
      } finally {
        setBusy(null);
      }
    },
    [data, schema, onSaveDraft, onContinue, toast],
  );

  // Autosave every 60 s while there are unsaved changes [PRD §7.8]
  const latest = useRef({ data, onSaveDraft });
  latest.current = { data, onSaveDraft };
  useEffect(() => {
    if (!canAutosave) return;
    const t = window.setInterval(async () => {
      if (!dirty.current) return;
      const errs = validateForm(schema, latest.current.data, { partial: true });
      if (Object.keys(errs).length) return;
      try {
        await latest.current.onSaveDraft(latest.current.data);
        dirty.current = false;
        setSavedAt(new Date());
        toast('Draft saved', 'info');
      } catch {
        /* the next manual save shows the error */
      }
    }, AUTOSAVE_MS);
    return () => window.clearInterval(t);
  }, [canAutosave, schema, toast]);

  /** "I am the father / I am the mother": copies the applicant's name, nationality and passport (still editable). */
  const applyParent = (who: 'father' | 'mother' | 'neither') => {
    setParent(who);
    if (who === 'neither' || !prefill) return;
    const fields = new Set(schema.sections.flatMap((s) => s.fields.map((f) => f.id)));
    const put = (id: string, v: string) => fields.has(id) && v && set(id, v);
    put(`${who}Name`, prefill.name);
    put(`${who}Nationality`, prefill.nationality);
    put(`${who}PassportNo`, prefill.passportNo);
    put(`${who}PassportIssueDate`, prefill.passportIssueDate);
    put(`${who}PassportIssuePlace`, prefill.passportIssuePlace);
    put(`${who}PassportExpiryDate`, prefill.passportExpiryDate);
    if (!data.presentAddress) put('presentAddress', prefill.presentAddress);
    if (!data.permanentAddressIndia) put('permanentAddressIndia', prefill.permanentAddressIndia);
    toast(`Filled the ${who}'s details from your profile. Check them before continuing.`, 'info');
  };

  const shownErrors = Object.fromEntries(Object.entries(errors).filter(([, v]) => v));
  return (
    <form
      method="post"
      noValidate
      className={styles.stack}
      onSubmit={(e) => {
        e.preventDefault();
        void run('continue');
      }}
    >
      {(Object.keys(shownErrors).length > 0 || formError) && <ErrorSummary ref={summaryRef} errors={shownErrors} labels={labels} message={formError} />}

      {objectionRemarks && (
        <div className={styles.objection} role="note">
          <Icon name="alert" size={20} />
          <div>
            <strong>Objection from the consular officer:</strong> {objectionRemarks}
          </div>
        </div>
      )}

      {applicant && (
        <section className={styles.applicantCard} aria-labelledby="applicant-title">
          <div className={styles.cardHead}>
            <h3 id="applicant-title" className={styles.h3}>
              Applicant (from your profile)
            </h3>
            <a href="/profile" target="_blank" rel="noopener noreferrer">
              Edit profile<span className="sr-only"> (opens in new tab)</span>
            </a>
          </div>
          <dl className={styles.factsRow}>
            <div>
              <dt>Name</dt>
              <dd>{applicant.name}</dd>
            </div>
            <div>
              <dt>Passport number</dt>
              <dd>{applicant.passportNo}</dd>
            </div>
            <div>
              <dt>Date of birth</dt>
              <dd>{applicant.dob}</dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd>
                {applicant.email}
                <br />
                {applicant.mobile}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {schema.sections.map((section) => (
        <fieldset key={section.id} className={styles.fieldset}>
          <legend className={styles.legend}>{section.title}</legend>
          {section.prefillControl && prefill && (
            <fieldset className={styles.radioGroup}>
              <legend className={styles.smallLegend}>Are you one of the parents?</legend>
              <div className={styles.radios}>
                {(
                  [
                    ['father', 'I am the father'],
                    ['mother', 'I am the mother'],
                    ['neither', 'Neither'],
                  ] as const
                ).map(([v, l]) => (
                  <label key={v} className={styles.radio}>
                    <input type="radio" name={`${section.id}-parent`} value={v} checked={parent === v} onChange={() => applyParent(v)} /> {l}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className={styles.grid2}>
            {section.fields.map((f) => (
              <Field key={f.id} f={f} value={data[f.id] ?? ''} error={errors[f.id]} required={isRequired(f, data)} flagged={flaggedFields.includes(f.id)} onChange={(v) => set(f.id, v)} />
            ))}
          </div>
        </fieldset>
      ))}

      <div className={styles.actionsBetween}>
        <span className={styles.muted} aria-live="polite">
          {savedAt ? `Draft saved at ${savedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </span>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => void run('draft')} disabled={!!busy}>
            {busy === 'draft' ? 'Saving…' : 'Save draft'}
          </Button>
          <Button type="submit" disabled={!!busy}>
            {busy === 'continue' ? 'Saving…' : 'Save & continue'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Field({ f, value, error, required, flagged, onChange }: { f: FormFieldDef; value: string; error?: string; required: boolean; flagged: boolean; onChange: (v: string) => void }) {
  const id = fieldId(f.id);
  const wide = f.type === 'textarea';
  const hint = [f.hint, f.type === 'date' ? 'DD-MM-YYYY' : null, flagged ? '⚠ The officer asked you to correct this' : null].filter(Boolean).join(' · ') || undefined;
  let control;
  switch (f.type) {
    case 'textarea':
      control = <Textarea id={id} value={value} maxLength={f.maxLength} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'date':
      control = <DateInput id={id} value={value} onChange={(e) => onChange(e.target.value)} onPick={onChange} autoComplete="off" />;
      break;
    case 'select':
    case 'radio':
      control = (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {resolveOptions(f.options).map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
      );
      break;
    default:
      control = (
        <Input
          id={id}
          type={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'}
          value={value}
          maxLength={f.maxLength}
          onChange={(e) => onChange(e.target.value)}
          style={f.pattern === 'passport' ? { textTransform: 'uppercase' } : undefined}
          autoComplete="off"
        />
      );
  }
  return (
    <div className={`${wide ? styles.span2 : ''} ${flagged ? styles.flagged : ''}`}>
      <FormField label={f.label} required={required} error={error} hint={hint} count={f.type === 'textarea' && f.maxLength ? { value: value.length, max: f.maxLength } : undefined}>
        {control}
      </FormField>
    </div>
  );
}
