import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, post } from '../../api/client';
import { Captcha, ErrorSummary, fieldId, OtpInput, useFocusOnError, type CaptchaHandle } from '../../forms/FormKit';
import { Button } from '../../ui/Button';
import { FormField, Input } from '../../ui/FormField';
import { useToast } from '../../ui/Toast';
import { ACCOUNT_BENEFITS, AuthShell } from './AuthShell';
import styles from './Auth.module.css';

/** Activate account (PRD §7.3): 6-digit code or the link from the email; resend needs a captcha. */
export function Activate() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [linkState, setLinkState] = useState<'idle' | 'working' | 'failed'>(params.get('token') ? 'working' : 'idle');
  const summary = useFocusOnError();
  const token = params.get('token');

  const done = (alreadyActive?: boolean) => {
    toast(alreadyActive ? 'Your account is already active. Please log in.' : 'Account activated. Please log in.');
    navigate(`/login?activated=1${email ? `&email=${encodeURIComponent(email)}` : ''}`, { replace: true });
  };

  // Activation link from the email
  const tried = useRef(false);
  useEffect(() => {
    if (!token || tried.current) return;
    tried.current = true;
    post<{ activated?: boolean; alreadyActive?: boolean }>('/auth/activate', { token })
      .then((r) => done(r.alreadyActive))
      .catch((e) => {
        setLinkState('failed');
        setMessage(e instanceof ApiError ? e.message : 'The link could not be used. Enter the code instead.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string | undefined> = {};
    if (!email.trim()) errs.email = 'Enter your email address';
    if (!/^\d{6}$/.test(code)) errs.code = 'Enter the 6-digit code from the email';
    setErrors(errs);
    setMessage('');
    if (Object.keys(errs).length) return summary.focus();
    setBusy(true);
    try {
      const r = await post<{ activated?: boolean; alreadyActive?: boolean }>('/auth/activate', { email, code });
      done(r.alreadyActive);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors ?? {});
        if (!err.fieldErrors) setMessage(err.message);
      }
      summary.focus();
    } finally {
      setBusy(false);
    }
  };

  if (linkState === 'working') {
    return (
      <AuthShell title="Activating your account" panelTitle="Almost there" benefits={ACCOUNT_BENEFITS}>
        <p role="status">Checking your activation link…</p>
      </AuthShell>
    );
  }

  const hasErrors = Object.values(errors).some(Boolean) || !!message;
  return (
    <AuthShell
      title="Activate your account"
      panelTitle="Almost there"
      benefits={ACCOUNT_BENEFITS}
      intro={<p>We emailed a 6-digit activation code. It is valid for 24 hours. You can also use the link in the email.</p>}
    >
      {params.get('registered') && !hasErrors && (
        <div className={`${styles.banner} ${styles.bannerSuccess}`} role="status">
          <p>
            Your account has been created. Check <strong>{email}</strong> for the activation code. If you cannot find it, look in your spam folder.
          </p>
        </div>
      )}
      {hasErrors && <ErrorSummary ref={summary.ref} errors={errors} labels={{ email: 'Email', code: 'Activation code' }} message={message} />}
      <form method="post" onSubmit={submit} noValidate className={styles.form}>
        <FormField label="Email" required error={errors.email}>
          <Input id={fieldId('email')} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <OtpInput value={code} onChange={setCode} error={errors.code} />
        <Button type="submit" className={styles.full} disabled={busy}>
          {busy ? 'Activating…' : 'Activate'}
        </Button>
      </form>
      <ResendCode email={email} />
      <ul className={styles.links}>
        <li>
          Already activated? <Link to="/login">Log in</Link>
        </li>
        <li>
          New user? <Link to="/register">Register</Link>
        </li>
      </ul>
    </AuthShell>
  );
}

/** Resend code [BR-A1-12]: captcha required; once per 60 s, at most 5 per hour (enforced by the API). */
function ResendCode({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [captcha, setCaptcha] = useState({ id: '', answer: '' });
  const [status, setStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const capRef = useRef<CaptchaHandle>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const send = async () => {
    setStatus(null);
    if (!email.trim()) return setStatus({ tone: 'err', text: 'Enter your email address above first.' });
    setBusy(true);
    try {
      const r = await post<{ message: string }>('/auth/resend-activation', { email, captchaId: captcha.id, captchaAnswer: captcha.answer });
      setStatus({ tone: 'ok', text: r.message });
      setCooldown(60);
    } catch (e) {
      setStatus({ tone: 'err', text: e instanceof ApiError ? (e.fieldErrors?.captchaAnswer ?? e.fieldErrors?.email ?? e.message) : 'Could not send. Try again.' });
    } finally {
      capRef.current?.refresh();
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 18 }}>
      {!open ? (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Resend code
        </Button>
      ) : (
        <section aria-labelledby="resend-title" className={styles.form}>
          <h2 id="resend-title" style={{ fontSize: '1.0625rem' }}>
            Get a new code
          </h2>
          <Captcha ref={capRef} value={captcha.answer} onChange={(answer, id) => setCaptcha({ id, answer })} />
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => void send()} disabled={busy || cooldown > 0} disabledReason={cooldown > 0 ? `You can ask again in ${cooldown} seconds` : undefined}>
              {cooldown > 0 ? `Resend code (${cooldown}s)` : busy ? 'Sending…' : 'Send new code'}
            </Button>
          </div>
        </section>
      )}
      <div role="status" aria-live="polite">
        {status && <div className={`${styles.banner} ${status.tone === 'ok' ? styles.bannerSuccess : styles.bannerError}`} style={{ marginTop: 12 }}><p>{status.text}</p></div>}
      </div>
    </div>
  );
}
