import 'dotenv/config';

const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== '' && process.env[name] !== undefined ? v : fallback;
};
const str = (name: string, fallback = '') => process.env[name] ?? fallback;

const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
const onVercel = !!process.env.VERCEL;

/** All [CONFIG] values (PRD §0.4) come from here, never hard-coded in services. */
export const config = {
  isProd,
  onVercel,
  appBaseUrl: str('APP_BASE_URL', process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:5173'),
  jwtAccessSecret: str('JWT_ACCESS_SECRET'),
  accessTokenMinutes: num('ACCESS_TOKEN_MINUTES', 15),
  sessionIdleMinutes: num('SESSION_IDLE_MINUTES', 15),
  refreshTokenDays: num('REFRESH_TOKEN_DAYS', 1),
  /** Secure cookies everywhere except plain-http local development */
  cookieSecure: str('COOKIE_SECURE', onVercel ? 'true' : 'false') === 'true',
  loginMaxAttempts: num('LOGIN_MAX_ATTEMPTS', 5),
  loginLockMinutes: num('LOGIN_LOCK_MINUTES', 30),
  activationCodeHours: num('ACTIVATION_CODE_HOURS', 24),
  activationMaxAttempts: num('ACTIVATION_MAX_ATTEMPTS', 5),
  resendCooldownSeconds: num('RESEND_COOLDOWN_SECONDS', 60),
  resendMaxPerHour: num('RESEND_MAX_PER_HOUR', 5),
  resetLinkMinutes: num('RESET_LINK_MINUTES', 30),
  passwordHistory: num('PASSWORD_HISTORY', 3),
  bcryptCost: num('BCRYPT_COST', 12),
  captchaMinutes: num('CAPTCHA_MINUTES', 5),
  trackMaxFailures: num('TRACK_MAX_FAILURES', 5),
  trackBlockMinutes: num('TRACK_BLOCK_MINUTES', 15),
  /** Booking (PRD §7.12, F5): window shown, notice needed to book, cut-off for changes, reschedule limit */
  bookingWindowDays: num('BOOKING_WINDOW_DAYS', 30),
  bookingLeadHours: num('BOOKING_LEAD_HOURS', 24),
  appointmentChangeCutoffHours: num('APPOINTMENT_CHANGE_CUTOFF_HOURS', 24),
  maxReschedules: num('MAX_RESCHEDULES', 2),
  /** "smtp" sends real mail; "outbox" only records it (shown on /dev/outbox when enabled) */
  mailTransport: str('MAIL_TRANSPORT', process.env.SMTP_HOST && process.env.SMTP_HOST !== 'localhost' ? 'smtp' : 'outbox'),
  smtp: {
    host: str('SMTP_HOST', 'localhost'),
    port: num('SMTP_PORT', 1025),
    user: str('SMTP_USER'),
    pass: str('SMTP_PASS'),
    from: str('MAIL_FROM', 'eSeva <no-reply@eseva.test>'),
  },
  /** Lets testers read emails in the browser. Never enable on a public production site. */
  devOutbox: str('ENABLE_DEV_OUTBOX', isProd ? 'false' : 'true') === 'true',
  /** Captcha answer accepted in automated tests only (never set in production) */
  captchaTestBypass: !isProd ? str('CAPTCHA_TEST_BYPASS') : '',
};

export function assertConfig() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  if (!config.jwtAccessSecret || config.jwtAccessSecret === 'change-me' || config.jwtAccessSecret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be a random string of at least 32 characters');
  }
}
