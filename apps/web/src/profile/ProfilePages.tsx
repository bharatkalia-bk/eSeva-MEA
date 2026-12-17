import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PASSPORT_WARNING_DAYS, type Profile } from '@eseva/shared';
import { get } from '../api/client';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Stepper, type StepState } from '../ui/Stepper';
import { useToast } from '../ui/Toast';
import { ContactForm, PassportForm, PersonalForm } from './ProfileSections';
import styles from './Profile.module.css';

export const useProfile = () => useQuery({ queryKey: ['profile'], queryFn: () => get<Profile>('/profile') });

const STEPS = ['Passport details', 'Personal details', 'Contact & address', 'Review'] as const;

function Breadcrumb({ current }: { current: string }) {
  return (
    <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
      <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">{current}</span>
    </nav>
  );
}

/** Passport expiring within 6 months (or expired) banner [BR-A2-03, PRD §7.6]. */
export function PassportBanner({ profile }: { profile: Profile }) {
  const d = profile.passportExpiresInDays;
  if (d === null || d >= PASSPORT_WARNING_DAYS) return null;
  const expired = d < 0;
  return (
    <div className={`${styles.banner} ${expired ? styles.bannerError : styles.bannerWarn}`} role="status">
      <Icon name="alert" size={20} />
      <p>
        {expired ? (
          <>
            <strong>Your passport has expired</strong> ({profile.passport?.passportExpiryDate}). You cannot apply for a service until you update your
            passport details.
          </>
        ) : (
          <>
            <strong>Your passport expires on {profile.passport?.passportExpiryDate}</strong> ({d} days). Many services need at least 6 months of
            validity. Update your passport details after renewal.
          </>
        )}
      </p>
    </div>
  );
}

/**
 * Complete profile `/profile/complete` (PRD §7.6): Passport → Personal → Contact & address → Review.
 * Required before applying [BR-A2-01]. Resumes at the first unsaved section.
 */
export function ProfileComplete() {
  const { data: profile, isLoading } = useProfile();
  const navigate = useNavigate();
  const [step, setStep] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (profile && step === null) {
      const s = profile.sections;
      setStep(!s.passport ? 0 : !s.personal ? 1 : !s.contact ? 2 : 3);
    }
  }, [profile, step]);

  const go = (n: number) => {
    setStep(n);
    window.setTimeout(() => heading.current?.focus(), 0);
  };

  if (isLoading || !profile || step === null)
    return (
      <ApplicantPortal>
        <p role="status">Loading your profile…</p>
      </ApplicantPortal>
    );

  const state = (i: number): StepState => (i === step ? 'current' : i < step || (i < 3 && Object.values(profile.sections)[i]) ? 'done' : 'pending');

  return (
    <ApplicantPortal>
      <Breadcrumb current="Complete your profile" />
      <div>
        <h1 className={styles.h1}>Complete your profile</h1>
        <p className={styles.lead}>
          Welcome, {profile.firstName}. We need these details once; they fill your applications automatically. You can apply for a service when all
          three sections are saved.
        </p>
      </div>
      <Stepper label="Profile steps" steps={STEPS.map((label, i) => ({ label, state: state(i) }))} />
      <Panel aria-labelledby="step-title">
        <h2 id="step-title" ref={heading} tabIndex={-1} className={styles.h2}>
          Step {step + 1} of 4: {STEPS[step]}
        </h2>
        {step === 0 && <PassportForm profile={profile} submitLabel="Save & continue" onSaved={() => go(1)} />}
        {step === 1 && <PersonalForm profile={profile} submitLabel="Save & continue" onSaved={() => go(2)} onCancel={() => go(0)} />}
        {step === 2 && <ContactForm profile={profile} submitLabel="Save & continue" onSaved={() => go(3)} onCancel={() => go(1)} />}
        {step === 3 && (
          <div className={styles.form}>
            <PassportBanner profile={profile} />
            <ProfileSummary profile={profile} onEdit={(i) => go(i)} />
            {profile.completedAt ? (
              <div className={styles.actions}>
                <Button onClick={() => navigate('/dashboard', { replace: true })}>Go to dashboard</Button>
              </div>
            ) : (
              <p className={styles.note}>Some sections are still missing. Use Edit to complete them.</p>
            )}
          </div>
        )}
      </Panel>
    </ApplicantPortal>
  );
}

/** Read-only summary of all sections, used on the review step and My Profile. */
function ProfileSummary({ profile, onEdit }: { profile: Profile; onEdit: (section: number) => void }) {
  const p = profile;
  const addr = (a: Record<string, string | undefined>, keys: string[]) => keys.map((k) => a[k]).filter(Boolean).join(', ');
  return (
    <div className={styles.summary}>
      <SummaryCard title="Passport details" onEdit={() => onEdit(0)} complete={p.sections.passport}>
        <Row label="Passport number" value={p.passportNo} />
        <Row label="Issue date" value={p.passport?.passportIssueDate} />
        <Row label="Expiry date" value={p.passport?.passportExpiryDate} />
        <Row label="Place of issue" value={p.passport?.passportIssuePlace} />
      </SummaryCard>
      <SummaryCard title="Personal details" onEdit={() => onEdit(1)} complete={p.sections.personal}>
        <Row label="Name" value={[p.firstName, p.surname].filter(Boolean).join(' ')} />
        <Row label="Date of birth" value={p.dob} />
        <Row label="Gender" value={p.personal?.gender} />
        <Row label="Place of birth" value={p.personal ? `${p.personal.placeOfBirth}, ${p.personal.countryOfBirth}` : undefined} />
        <Row label="Occupation" value={p.personal?.occupation} />
        <Row label="Father’s name" value={p.personal?.fatherName} />
        <Row label="Mother’s name" value={p.personal?.motherName} />
        <Row label="Marital status" value={p.personal ? [p.personal.maritalStatus, p.personal.spouseName].filter(Boolean).join(' – ') : undefined} />
      </SummaryCard>
      <SummaryCard title="Contact & address" onEdit={() => onEdit(2)} complete={p.sections.contact}>
        <Row label="Email" value={p.email} />
        <Row label="Mobile" value={p.contact.mobile} />
        {p.contact.altMobile && <Row label="Alternate number" value={p.contact.altMobile} />}
        <Row label="Current address" value={p.sections.contact ? addr(p.contact.currentAddress, ['line1', 'line2', 'city', 'state', 'postalCode', 'country']) : undefined} />
        <Row
          label="Permanent address in India"
          value={p.sections.contact ? addr(p.contact.permanentAddressIndia, ['line1', 'line2', 'city', 'district', 'state', 'pin']) : undefined}
        />
      </SummaryCard>
    </div>
  );
}

function SummaryCard({ title, onEdit, complete, children }: { title: string; onEdit: () => void; complete: boolean; children: ReactNode }) {
  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.cardHead}>
        <h3 className={styles.h3}>{title}</h3>
        {!complete && <span className={styles.missing}>Not completed</span>}
        <Button variant="secondary" size="sm" icon={<Icon name="edit" size={16} />} onClick={onEdit}>
          Edit<span className="sr-only"> {title.toLowerCase()}</span>
        </Button>
      </div>
      <dl className={styles.dl}>{children}</dl>
    </section>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className={styles.row}>
      <dt>{label}</dt>
      <dd>{value || '—'}</dd>
    </div>
  );
}

/** My Profile `/profile`: read-only cards with Edit per section; changes apply to future applications only [BR-A2-04]. */
export function MyProfile() {
  const { data: profile, isLoading } = useProfile();
  const [editing, setEditing] = useState<number | null>(null);
  const toast = useToast();
  const heading = useRef<HTMLHeadingElement>(null);

  const done = () => {
    setEditing(null);
    toast('Your profile has been updated.');
    window.setTimeout(() => heading.current?.focus(), 0);
  };

  return (
    <ApplicantPortal>
      <Breadcrumb current="My Profile" />
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.h1} ref={heading} tabIndex={-1}>
            My Profile
          </h1>
          <p className={styles.lead}>Changes apply to applications you start from now on. Submitted applications keep the details they were sent with.</p>
        </div>
        <ButtonLink to="/login-history" variant="secondary" size="sm" icon={<Icon name="history" size={16} />}>
          Login history
        </ButtonLink>
      </div>
      {isLoading || !profile ? (
        <p role="status">Loading your profile…</p>
      ) : (
        <>
          <PassportBanner profile={profile} />
          {editing === null ? (
            <ProfileSummary profile={profile} onEdit={setEditing} />
          ) : (
            <Panel aria-labelledby="edit-title">
              <h2 id="edit-title" className={styles.h2}>
                Edit {STEPS[editing].toLowerCase()}
              </h2>
              {editing === 0 && <PassportForm profile={profile} submitLabel="Save changes" onSaved={done} onCancel={() => setEditing(null)} />}
              {editing === 1 && <PersonalForm profile={profile} submitLabel="Save changes" onSaved={done} onCancel={() => setEditing(null)} />}
              {editing === 2 && <ContactForm profile={profile} submitLabel="Save changes" onSaved={done} onCancel={() => setEditing(null)} />}
            </Panel>
          )}
        </>
      )}
    </ApplicantPortal>
  );
}
