import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerSchema, type RegisterInput } from '@eseva/shared';
import { post } from '../../api/client';
import { Captcha, ErrorSummary, fieldId, PasswordField, type CaptchaHandle } from '../../forms/FormKit';
import { useApiForm } from '../../forms/useApiForm';
import { Button } from '../../ui/Button';
import { Checkbox, FormField, Input, Select } from '../../ui/FormField';
import { DIAL_CODES, NATIONALITIES } from '../../forms/countries';
import { ACCOUNT_BENEFITS, AuthShell, DateInput } from './AuthShell';
import styles from './Auth.module.css';

const LABELS: Record<string, string> = {
  firstName: 'First name',
  surname: 'Surname',
  email: 'Email',
  mobileCountry: 'Country code',
  mobile: 'Mobile number',
  dob: 'Date of birth',
  passportNo: 'Passport number',
  nationality: 'Nationality',
  password: 'Password',
  confirmPassword: 'Confirm password',
  captchaAnswer: 'Captcha',
  acceptTerms: 'Terms of Use and Privacy Policy',
};

/** Register (PRD §7.2, SOW A1). */
export function Register() {
  const navigate = useNavigate();
  const capRef = useRef<CaptchaHandle>(null);
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<RegisterInput>(registerSchema, {
    firstName: '',
    surname: '',
    email: '',
    mobileCountry: 'IN',
    mobile: '',
    dob: '',
    passportNo: '',
    nationality: 'INDIA',
    password: '',
    confirmPassword: '',
    captchaId: '',
    captchaAnswer: '',
    acceptTerms: false as unknown as true,
  });
  const { register, watch, setValue } = form;
  const reg = (name: keyof RegisterInput) => ({ id: fieldId(name), ...register(name) });

  const onSubmit = submit(async (v) => {
    try {
      const res = await post<{ email: string }>('/auth/register', v);
      navigate(`/activate?email=${encodeURIComponent(res.email)}&registered=1`);
    } catch (e) {
      capRef.current?.refresh();
      throw e;
    }
  });

  return (
    <AuthShell
      title="Register"
      panelTitle="Create your eSeva account"
      benefits={ACCOUNT_BENEFITS}
      intro={<p>All fields marked * are required. Enter your details exactly as they appear in your passport.</p>}
    >
      {summaryShown && <ErrorSummary ref={summaryRef} errors={errors} labels={LABELS} message={formError} />}
      <form method="post" onSubmit={onSubmit} noValidate className={styles.form}>
        <div className={styles.grid2}>
          <FormField label="First name" required error={errors.firstName} hint="Include middle name, if any">
            <Input {...reg('firstName')} autoComplete="given-name" />
          </FormField>
          <FormField label="Surname" error={errors.surname}>
            <Input {...reg('surname')} autoComplete="family-name" />
          </FormField>
        </div>
        <FormField label="Email" required error={errors.email} hint="We send your activation code to this address">
          <Input {...reg('email')} type="email" autoComplete="email" spellCheck={false} />
        </FormField>
        <div className={styles.mobileRow}>
          <FormField label="Country code" required error={errors.mobileCountry}>
            <Select {...reg('mobileCountry')} autoComplete="tel-country-code">
              {DIAL_CODES.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.name} (+{c.code})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Mobile number" required error={errors.mobile}>
            <Input {...reg('mobile')} type="tel" inputMode="tel" autoComplete="tel-national" />
          </FormField>
        </div>
        <div className={styles.grid2}>
          <FormField label="Date of birth" required error={errors.dob} hint="DD-MM-YYYY. You must be 18 or older.">
            <DateInput {...reg('dob')} max={new Date().toISOString().slice(0, 10)} onPick={(d) => setValue('dob', d, { shouldValidate: true })} />
          </FormField>
          <FormField label="Passport number" required error={errors.passportNo} hint="6 to 9 letters and numbers">
            <Input {...reg('passportNo')} autoCapitalize="characters" spellCheck={false} autoComplete="off" style={{ textTransform: 'uppercase' }} />
          </FormField>
        </div>
        <FormField label="Nationality" required error={errors.nationality}>
          <Select {...reg('nationality')}>
            {NATIONALITIES.map((n) => (
              <option key={n} value={n}>
                {n.charAt(0) + n.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
        </FormField>
        <PasswordField label="Password" showChecklist error={errors.password} autoComplete="new-password" {...register('password')} value={watch('password')} />
        <PasswordField label="Confirm password" error={errors.confirmPassword} autoComplete="new-password" {...register('confirmPassword')} value={watch('confirmPassword')} />
        <Captcha
          ref={capRef}
          value={watch('captchaAnswer')}
          error={errors.captchaAnswer}
          onChange={(answer, id) => {
            setValue('captchaId', id);
            setValue('captchaAnswer', answer, { shouldValidate: form.formState.isSubmitted });
          }}
        />
        <Checkbox
          id={fieldId('acceptTerms')}
          {...register('acceptTerms')}
          error={errors.acceptTerms}
          label={
            <>
              I agree to the <Link to="/terms-of-use" target="_blank">Terms of Use<span className="sr-only"> (opens in new tab)</span></Link> and{' '}
              <Link to="/privacy-policy" target="_blank">Privacy Policy<span className="sr-only"> (opens in new tab)</span></Link>, and consent to eSeva
              processing my personal data to provide consular services. <span aria-hidden="true" style={{ color: 'var(--error-text)' }}>*</span>
            </>
          }
          aria-required="true"
        />
        <Button type="submit" className={styles.full} disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
        <p className={styles.note}>The activation code is sent to your email only.</p>
      </form>
      <ul className={styles.links}>
        <li>
          Already registered? <Link to="/login">Log in</Link>
        </li>
        <li>
          Didn’t activate yet? <Link to="/activate">Activate account</Link>
        </li>
      </ul>
    </AuthShell>
  );
}
