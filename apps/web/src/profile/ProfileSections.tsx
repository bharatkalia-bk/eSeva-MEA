import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  contactSectionSchema,
  GENDERS,
  INDIAN_STATES,
  MARITAL_STATUSES,
  passportSectionSchema,
  personalSectionSchema,
  type ContactSection,
  type PassportSection,
  type PersonalSection,
  type Profile,
} from '@eseva/shared';
import { put } from '../api/client';
import { ErrorSummary, fieldId } from '../forms/FormKit';
import { useApiForm } from '../forms/useApiForm';
import { DIAL_CODES } from '../forms/countries';
import { DateInput } from '../pages/auth/AuthShell';
import { Button } from '../ui/Button';
import { FormField, Input, Select } from '../ui/FormField';
import { Icon } from '../ui/Icon';
import styles from './Profile.module.css';

const COUNTRY_NAMES = DIAL_CODES.map((c) => c.name);
const today = () => new Date().toISOString().slice(0, 10);

type SectionProps = {
  profile: Profile;
  onSaved: (p: Profile) => void;
  submitLabel: string;
  onCancel?: () => void;
};

/** Read-only value from registration with a lock icon (PRD §7.6). */
export function LockedField({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className={styles.locked}>
      <div className={styles.lockedLabel}>
        <Icon name="lock" size={14} /> {label}
      </div>
      <div className={styles.lockedValue}>{value || '—'}</div>
      {note && <div className={styles.lockedNote}>{note}</div>}
    </div>
  );
}

function Actions({ submitLabel, onCancel, busy }: { submitLabel: string; onCancel?: () => void; busy: boolean }) {
  return (
    <div className={styles.actions}>
      {onCancel && (
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </div>
  );
}

function useSave(onSaved: (p: Profile) => void) {
  const qc = useQueryClient();
  return async (path: string, body: unknown) => {
    const p = await put<Profile>(path, body);
    qc.setQueryData(['profile'], p);
    await qc.invalidateQueries({ queryKey: ['me'] });
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
    onSaved(p);
  };
}

// ───────────────────────── Passport ─────────────────────────

export function PassportForm({ profile, onSaved, submitLabel, onCancel }: SectionProps) {
  const save = useSave(onSaved);
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<PassportSection>(passportSectionSchema, {
    passportIssueDate: profile.passport?.passportIssueDate ?? '',
    passportIssuePlace: profile.passport?.passportIssuePlace ?? '',
    passportExpiryDate: profile.passport?.passportExpiryDate ?? '',
  });
  const { register, setValue } = form;
  const reg = (n: keyof PassportSection) => ({ id: fieldId(n), ...register(n) });
  return (
    <form method="post" noValidate className={styles.form} onSubmit={submit((v) => save('/profile/passport', v))}>
      {summaryShown && (
        <ErrorSummary
          ref={summaryRef}
          errors={errors}
          message={formError}
          labels={{ passportIssueDate: 'Issue date', passportIssuePlace: 'Place of issue', passportExpiryDate: 'Expiry date' }}
        />
      )}
      <LockedField
        label="Passport number"
        value={profile.passportNo}
        note={
          <span title="Passport number changes come in a later phase">
            To change it, <span aria-disabled="true" className={styles.disabledLink}>request a change</span> (available later)
          </span>
        }
      />
      <div className={styles.grid2}>
        <FormField label="Issue date" required error={errors.passportIssueDate} hint="DD-MM-YYYY">
          <DateInput {...reg('passportIssueDate')} autoComplete="off" max={today()} onPick={(d) => setValue('passportIssueDate', d, { shouldValidate: true })} />
        </FormField>
        <FormField label="Expiry date" required error={errors.passportExpiryDate} hint="DD-MM-YYYY">
          <DateInput {...reg('passportExpiryDate')} autoComplete="off" onPick={(d) => setValue('passportExpiryDate', d, { shouldValidate: true })} />
        </FormField>
      </div>
      <FormField label="Place of issue" required error={errors.passportIssuePlace} hint="As printed in your passport">
        <Input {...reg('passportIssuePlace')} />
      </FormField>
      <p className={styles.note}>Uploading a copy of your passport arrives with document uploads in Phase 3. It is optional here.</p>
      <Actions submitLabel={submitLabel} onCancel={onCancel} busy={form.formState.isSubmitting} />
    </form>
  );
}

// ───────────────────────── Personal ─────────────────────────

export function PersonalForm({ profile, onSaved, submitLabel, onCancel }: SectionProps) {
  const save = useSave(onSaved);
  const p = profile.personal;
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<PersonalSection>(personalSectionSchema, {
    gender: p?.gender ?? ('' as PersonalSection['gender']),
    placeOfBirth: p?.placeOfBirth ?? '',
    countryOfBirth: p?.countryOfBirth ?? 'India',
    occupation: p?.occupation ?? '',
    fatherName: p?.fatherName ?? '',
    motherName: p?.motherName ?? '',
    maritalStatus: p?.maritalStatus ?? ('' as PersonalSection['maritalStatus']),
    spouseName: p?.spouseName ?? '',
  });
  const { register, watch } = form;
  const reg = (n: keyof PersonalSection) => ({ id: fieldId(n), ...register(n) });
  const married = watch('maritalStatus') === 'Married';
  return (
    <form method="post" noValidate className={styles.form} onSubmit={submit((v) => save('/profile/personal', v))}>
      {summaryShown && (
        <ErrorSummary
          ref={summaryRef}
          errors={errors}
          message={formError}
          labels={{
            gender: 'Gender',
            placeOfBirth: 'Place of birth',
            countryOfBirth: 'Country of birth',
            occupation: 'Occupation',
            fatherName: 'Father’s full name',
            motherName: 'Mother’s full name',
            maritalStatus: 'Marital status',
            spouseName: 'Spouse’s full name',
          }}
        />
      )}
      <div className={styles.grid2}>
        <LockedField label="Name" value={[profile.firstName, profile.surname].filter(Boolean).join(' ')} />
        <LockedField label="Date of birth" value={profile.dob} />
      </div>
      <div className={styles.grid2}>
        <FormField label="Gender" required error={errors.gender}>
          <Select {...reg('gender')}>
            <option value="">Choose…</option>
            {GENDERS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </Select>
        </FormField>
        <FormField label="Occupation" required error={errors.occupation}>
          <Input {...reg('occupation')} autoComplete="organization-title" />
        </FormField>
        <FormField label="Place of birth" required error={errors.placeOfBirth} hint="Town or city">
          <Input {...reg('placeOfBirth')} />
        </FormField>
        <FormField label="Country of birth" required error={errors.countryOfBirth}>
          <Select {...reg('countryOfBirth')}>
            {COUNTRY_NAMES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </FormField>
        <FormField label="Father’s full name" required error={errors.fatherName}>
          <Input {...reg('fatherName')} />
        </FormField>
        <FormField label="Mother’s full name" required error={errors.motherName}>
          <Input {...reg('motherName')} />
        </FormField>
        <FormField label="Marital status" required error={errors.maritalStatus}>
          <Select {...reg('maritalStatus')}>
            <option value="">Choose…</option>
            {MARITAL_STATUSES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </FormField>
        {married && (
          <FormField label="Spouse’s full name" required error={errors.spouseName}>
            <Input {...reg('spouseName')} />
          </FormField>
        )}
      </div>
      <p className={styles.note}>Adding a photograph arrives with document uploads in Phase 3. It is optional here.</p>
      <Actions submitLabel={submitLabel} onCancel={onCancel} busy={form.formState.isSubmitting} />
    </form>
  );
}

// ───────────────────────── Contact & address ─────────────────────────

export function ContactForm({ profile, onSaved, submitLabel, onCancel }: SectionProps) {
  const save = useSave(onSaved);
  const c = profile.contact;
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<ContactSection>(contactSectionSchema, {
    mobileCountry: c.mobileCountry,
    mobile: c.mobile,
    altMobile: c.altMobile ?? '',
    currentAddress: { ...c.currentAddress, country: c.currentAddress.country || 'United States' },
    permanentAddressIndia: c.permanentAddressIndia,
  });
  const { register } = form;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const reg = (n: any) => ({ id: fieldId(n), ...register(n) });
  return (
    <form method="post" noValidate className={styles.form} onSubmit={submit((v) => save('/profile/contact', v))}>
      {summaryShown && (
        <ErrorSummary
          ref={summaryRef}
          errors={errors}
          message={formError}
          labels={{
            mobile: 'Mobile number',
            altMobile: 'Alternate number',
            'currentAddress.line1': 'Current address line 1',
            'currentAddress.city': 'Current address city',
            'currentAddress.postalCode': 'Postal code',
            'currentAddress.country': 'Country',
            'permanentAddressIndia.line1': 'Permanent address line 1',
            'permanentAddressIndia.city': 'City / town',
            'permanentAddressIndia.district': 'District',
            'permanentAddressIndia.state': 'State',
            'permanentAddressIndia.pin': 'PIN code',
          }}
        />
      )}
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Contact</legend>
        <div className={styles.grid2}>
          <LockedField label="Email" value={profile.email} note="You can change your email from Settings later" />
          <LockedField label="Nationality" value={profile.nationality.charAt(0) + profile.nationality.slice(1).toLowerCase()} />
        </div>
        <div className={styles.mobileRow}>
          <FormField label="Country code" required>
            <Select {...reg('mobileCountry')} autoComplete="tel-country-code">
              {DIAL_CODES.map((d) => (
                <option key={d.iso} value={d.iso}>
                  {d.name} (+{d.code})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Mobile number" required error={errors.mobile}>
            <Input {...reg('mobile')} type="tel" autoComplete="tel-national" />
          </FormField>
        </div>
        <FormField label="Alternate number" error={errors.altMobile} hint="Optional. Include the country code, for example +91 98765 43210">
          <Input {...reg('altMobile')} type="tel" />
        </FormField>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Current address abroad</legend>
        <FormField label="Address line 1" required error={errors['currentAddress.line1']} hint="House or flat number and street">
          <Input {...reg('currentAddress.line1')} autoComplete="address-line1" />
        </FormField>
        <FormField label="Address line 2" error={errors['currentAddress.line2']}>
          <Input {...reg('currentAddress.line2')} autoComplete="address-line2" />
        </FormField>
        <div className={styles.grid2}>
          <FormField label="City" required error={errors['currentAddress.city']}>
            <Input {...reg('currentAddress.city')} autoComplete="address-level2" />
          </FormField>
          <FormField label="State / Province" error={errors['currentAddress.state']}>
            <Input {...reg('currentAddress.state')} autoComplete="address-level1" />
          </FormField>
          <FormField label="Postal code" required error={errors['currentAddress.postalCode']}>
            <Input {...reg('currentAddress.postalCode')} autoComplete="postal-code" />
          </FormField>
          <FormField label="Country" required error={errors['currentAddress.country']}>
            <Select {...reg('currentAddress.country')} autoComplete="country-name">
              {COUNTRY_NAMES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </FormField>
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Permanent address in India</legend>
        <FormField label="Address line 1" required error={errors['permanentAddressIndia.line1']} hint="House number and street">
          <Input {...reg('permanentAddressIndia.line1')} />
        </FormField>
        <FormField label="Address line 2" error={errors['permanentAddressIndia.line2']}>
          <Input {...reg('permanentAddressIndia.line2')} />
        </FormField>
        <div className={styles.grid2}>
          <FormField label="City / Town" required error={errors['permanentAddressIndia.city']}>
            <Input {...reg('permanentAddressIndia.city')} />
          </FormField>
          <FormField label="District" required error={errors['permanentAddressIndia.district']}>
            <Input {...reg('permanentAddressIndia.district')} />
          </FormField>
          <FormField label="State / Union Territory" required error={errors['permanentAddressIndia.state']}>
            <Select {...reg('permanentAddressIndia.state')}>
              <option value="">Choose…</option>
              {INDIAN_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="PIN code" required error={errors['permanentAddressIndia.pin']} hint="6 digits">
            <Input {...reg('permanentAddressIndia.pin')} inputMode="numeric" maxLength={6} />
          </FormField>
        </div>
      </fieldset>
      <Actions submitLabel={submitLabel} onCancel={onCancel} busy={form.formState.isSubmitting} />
    </form>
  );
}
