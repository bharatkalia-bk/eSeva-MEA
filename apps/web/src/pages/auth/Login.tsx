import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { loginSchema, type LoginInput } from '@eseva/shared';
import { ApiError, post } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Captcha, ErrorSummary, fieldId, PasswordField, type CaptchaHandle } from '../../forms/FormKit';
import { useApiForm } from '../../forms/useApiForm';
import { Button } from '../../ui/Button';
import { FormField, Input } from '../../ui/FormField';
import { ACCOUNT_BENEFITS, AuthShell } from './AuthShell';
import styles from './Auth.module.css';

/** Only same-site paths are allowed as a post-login destination (no open redirects). */
const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : null);

/** Login (PRD §7.4) for applicants and officers. */
export function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { reload } = useAuth();
  const capRef = useRef<CaptchaHandle>(null);
  const [inactive, setInactive] = useState(false);
  const { form, submit, errors, formError, summaryShown, summaryRef } = useApiForm<LoginInput>(loginSchema, {
    email: params.get('email') ?? '',
    password: '',
    captchaId: '',
    captchaAnswer: '',
  });
  const { register, watch, setValue } = form;

  const onSubmit = submit(async (v) => {
    setInactive(false);
    try {
      const r = await post<{ next: string }>('/auth/login', v);
      await reload();
      const next = safeNext(params.get('next'));
      // Applicants with an incomplete profile and officers with a seeded password always go to the required step first
      navigate(r.next === '/dashboard' && next ? next : r.next, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ACCOUNT_INACTIVE') setInactive(true);
      setValue('password', '');
      capRef.current?.refresh();
      throw e;
    }
  });

  const banner = params.get('expired')
    ? { cls: styles.bannerWarn, text: 'Your session ended because you were inactive. Please log in again.' }
    : params.get('loggedOut')
      ? { cls: styles.bannerSuccess, text: 'You have been logged out.' }
      : params.get('activated')
        ? { cls: styles.bannerSuccess, text: 'Your account is active. Log in to continue.' }
        : params.get('reset')
          ? { cls: styles.bannerSuccess, text: 'Your password has been changed. Log in with your new password.' }
          : null;

  return (
    <AuthShell title="Log in" panelTitle="Welcome to eSeva" benefits={ACCOUNT_BENEFITS}>
      {banner && !summaryShown && (
        <div className={`${styles.banner} ${banner.cls}`} role="status">
          <p>{banner.text}</p>
        </div>
      )}
      {summaryShown && <ErrorSummary ref={summaryRef} errors={errors} labels={{ email: 'Email', password: 'Password', captchaAnswer: 'Captcha' }} message={formError} />}
      {inactive && (
        <div className={`${styles.banner} ${styles.bannerWarn}`}>
          <p>
            Your account is not activated. <Link to={`/activate?email=${encodeURIComponent(watch('email'))}`}>Resend activation code</Link>
          </p>
        </div>
      )}
      <form method="post" onSubmit={onSubmit} noValidate className={styles.form}>
        <FormField label="Email" required error={errors.email}>
          <Input id={fieldId('email')} {...register('email')} type="email" autoComplete="username" spellCheck={false} />
        </FormField>
        <PasswordField label="Password" error={errors.password} autoComplete="current-password" {...register('password')} value={watch('password')} />
        <Captcha
          ref={capRef}
          value={watch('captchaAnswer')}
          error={errors.captchaAnswer}
          onChange={(answer, id) => {
            setValue('captchaId', id);
            setValue('captchaAnswer', answer, { shouldValidate: form.formState.isSubmitted });
          }}
        />
        <Button type="submit" className={styles.full} disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <ul className={styles.links}>
        <li>
          <Link to="/forgot-password">Forgot password?</Link>
        </li>
        <li>
          New user? <Link to="/register">Register</Link>
        </li>
        <li>
          Didn’t get the activation email? <Link to="/activate">Activate account</Link>
        </li>
      </ul>
    </AuthShell>
  );
}
