import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { changePasswordSchema, forgotPasswordSchema, resetPasswordSchema } from '@eseva/shared';
import { post } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Captcha, ErrorSummary, fieldId, PasswordField, type CaptchaHandle } from '../../forms/FormKit';
import { useApiForm } from '../../forms/useApiForm';
import { Button } from '../../ui/Button';
import { FormField, Input } from '../../ui/FormField';
import { ACCOUNT_BENEFITS, AuthShell } from './AuthShell';
import styles from './Auth.module.css';

type Forgot = { email: string; captchaId: string; captchaAnswer: string };
type Reset = { token: string; password: string; confirmPassword: string };
type Change = { currentPassword: string; password: string; confirmPassword: string };

/** Forgot password (PRD §7.5): always the same answer, whether or not the email exists. */
export function ForgotPassword() {
  const capRef = useRef<CaptchaHandle>(null);
  const [sent, setSent] = useState('');
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<Forgot>(forgotPasswordSchema, { email: '', captchaId: '', captchaAnswer: '' });
  const { register, watch, setValue } = form;
  const onSubmit = submit(async (v) => {
    try {
      const r = await post<{ message: string }>('/auth/forgot-password', v);
      setSent(r.message);
    } finally {
      capRef.current?.refresh();
    }
  });

  return (
    <AuthShell title="Forgot your password?" panelTitle="Reset your password" benefits={ACCOUNT_BENEFITS} intro={<p>Enter the email you registered with. We will send you a link to set a new password.</p>}>
      {sent ? (
        <div className={`${styles.banner} ${styles.bannerSuccess}`} role="status">
          <p>{sent} If you do not see it, check your spam folder.</p>
        </div>
      ) : (
        <>
          {summaryShown && <ErrorSummary ref={summaryRef} errors={errors} labels={{ email: 'Email', captchaAnswer: 'Captcha' }} message={formError} />}
          <form method="post" onSubmit={onSubmit} noValidate className={styles.form}>
            <FormField label="Email" required error={errors.email}>
              <Input id={fieldId('email')} {...register('email')} type="email" autoComplete="email" />
            </FormField>
            <Captcha
              ref={capRef}
              value={watch('captchaAnswer')}
              error={errors.captchaAnswer}
              onChange={(answer, id) => {
                setValue('captchaId', id);
                setValue('captchaAnswer', answer);
              }}
            />
            <Button type="submit" className={styles.full} disabled={form.formState.isSubmitting}>
              Send reset link
            </Button>
          </form>
        </>
      )}
      <ul className={styles.links}>
        <li>
          Remembered it? <Link to="/login">Log in</Link>
        </li>
      </ul>
    </AuthShell>
  );
}

/** Reset password from the emailed link: valid 30 minutes, single use [BR-A1-07]. */
export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<Reset>(resetPasswordSchema, { token, password: '', confirmPassword: '' });
  const { register, watch } = form;
  const onSubmit = submit(async (v) => {
    await post('/auth/reset-password', v);
    navigate('/login?reset=1', { replace: true });
  });

  return (
    <AuthShell title="Set a new password" panelTitle="Reset your password" benefits={ACCOUNT_BENEFITS} intro={<p>Your new password must be different from your last 3 passwords. You will be logged out of all devices.</p>}>
      {!token ? (
        <div className={`${styles.banner} ${styles.bannerError}`}>
          <p>
            This reset link is not complete. <Link to="/forgot-password">Request a new link</Link>.
          </p>
        </div>
      ) : (
        <>
          {summaryShown && (
            <ErrorSummary
              ref={summaryRef}
              errors={errors}
              labels={{ password: 'New password', confirmPassword: 'Confirm new password' }}
              message={formError}
            />
          )}
          {formError && /expired|used/.test(formError) && (
            <p>
              <Link to="/forgot-password">Request a new reset link</Link>
            </p>
          )}
          <form method="post" onSubmit={onSubmit} noValidate className={styles.form}>
            <PasswordField label="New password" showChecklist error={errors.password} autoComplete="new-password" {...register('password')} value={watch('password')} />
            <PasswordField label="Confirm new password" error={errors.confirmPassword} autoComplete="new-password" {...register('confirmPassword')} value={watch('confirmPassword')} />
            <Button type="submit" className={styles.full} disabled={form.formState.isSubmitting}>
              Change password
            </Button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

/** Change password – required on an officer's first login with a seeded password [BR-ST-06]. */
export function ChangePassword() {
  const { me, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<Change>(changePasswordSchema, { currentPassword: '', password: '', confirmPassword: '' });
  const { register, watch } = form;
  const onSubmit = submit(async (v) => {
    const r = await post<{ next: string }>('/auth/change-password', v);
    await qc.invalidateQueries({ queryKey: ['me'] });
    navigate(r.next, { replace: true });
  });

  if (loading) return null;
  if (!me) return <Navigate to="/login?next=/change-password" replace />;

  return (
    <AuthShell
      title="Change your password"
      panelTitle="Keep your account safe"
      benefits={['Use a password you do not use anywhere else', 'Never share your password, even with Mission staff', 'You will stay logged in on this device only']}
      intro={me.mustChangePassword ? <p>For security, you must change the password you were given before you continue.</p> : undefined}
    >
      {summaryShown && (
        <ErrorSummary
          ref={summaryRef}
          errors={errors}
          labels={{ currentPassword: 'Current password', password: 'New password', confirmPassword: 'Confirm new password' }}
          message={formError}
        />
      )}
      <form method="post" onSubmit={onSubmit} noValidate className={styles.form}>
        <PasswordField label="Current password" error={errors.currentPassword} autoComplete="current-password" {...register('currentPassword')} value={watch('currentPassword')} />
        <PasswordField label="New password" showChecklist error={errors.password} autoComplete="new-password" {...register('password')} value={watch('password')} />
        <PasswordField label="Confirm new password" error={errors.confirmPassword} autoComplete="new-password" {...register('confirmPassword')} value={watch('confirmPassword')} />
        <Button type="submit" className={styles.full} disabled={form.formState.isSubmitting}>
          Change password
        </Button>
      </form>
    </AuthShell>
  );
}
