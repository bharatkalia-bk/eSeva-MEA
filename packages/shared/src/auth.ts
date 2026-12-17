import { isValidPhoneNumber, type CountryCode } from 'libphonenumber-js/min';
import { z } from 'zod';
import { APPLICATION_NO_PATTERN } from './applicationNo';
import { PATTERNS, nameSchema, passwordSchema } from './validation';

/** Minimum age to register [CONFIG] – minors are applied for by parents. */
export const MIN_REGISTRATION_AGE = 18;

/** Parses DD-MM-YYYY or YYYY-MM-DD into a UTC date string YYYY-MM-DD, or null. */
export function parseDate(value: string): string | null {
  const v = value.trim();
  let y: number, m: number, d: number;
  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(v);
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else if (ymd) [y, m, d] = [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function ageOn(dobIso: string, on = new Date()): number {
  const [y, m, d] = dobIso.split('-').map(Number);
  let age = on.getUTCFullYear() - y;
  if (on.getUTCMonth() + 1 < m || (on.getUTCMonth() + 1 === m && on.getUTCDate() < d)) age--;
  return age;
}

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .max(254, 'Email address is too long')
  .email('Enter an email address in the format name@example.com')
  .transform((e) => e.toLowerCase());

export const captchaSchema = z.object({
  captchaId: z.string().uuid('Get a new captcha and try again'),
  captchaAnswer: z.string().trim().min(1, 'Enter the answer to the sum shown in the image').max(10),
});

export const passportNoSchema = z
  .string()
  .trim()
  .transform((p) => p.toUpperCase().replace(/\s+/g, ''))
  .pipe(z.string().regex(PATTERNS.passport, 'Enter a passport number of 6 to 9 letters and numbers'));

/** Registration form [PRD §7.2, BR-A1-01..03]. Shared by the web form and the API. */
export const registerSchema = z
  .object({
    firstName: nameSchema,
    surname: z.union([z.literal(''), nameSchema]).optional(),
    email: emailSchema,
    mobileCountry: z.string().length(2, 'Choose a country code'),
    mobile: z.string().trim().min(1, 'Enter your mobile number').max(20),
    dob: z.string().min(1, 'Enter your date of birth'),
    passportNo: passportNoSchema,
    nationality: z.string().min(1, 'Choose your nationality'),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Confirm your password'),
    acceptTerms: z.literal(true, { message: 'You must agree to the Terms of Use and Privacy Policy' }),
  })
  .merge(captchaSchema)
  .superRefine((v, ctx) => {
    if (v.password !== v.confirmPassword) ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match' });
    const dob = parseDate(v.dob);
    if (!dob) ctx.addIssue({ code: 'custom', path: ['dob'], message: 'Enter a real date in the format DD-MM-YYYY' });
    else if (new Date(`${dob}T00:00:00Z`) >= new Date()) ctx.addIssue({ code: 'custom', path: ['dob'], message: 'Date of birth must be in the past' });
    else if (ageOn(dob) < MIN_REGISTRATION_AGE)
      ctx.addIssue({ code: 'custom', path: ['dob'], message: `You must be ${MIN_REGISTRATION_AGE} or older to register. Parents apply on behalf of minors.` });
    try {
      if (!isValidPhoneNumber(v.mobile, v.mobileCountry as CountryCode))
        ctx.addIssue({ code: 'custom', path: ['mobile'], message: 'Enter a valid mobile number for the selected country' });
    } catch {
      ctx.addIssue({ code: 'custom', path: ['mobile'], message: 'Enter a valid mobile number for the selected country' });
    }
  });
export type RegisterInput = z.input<typeof registerSchema>;

export const activateSchema = z.union([
  z.object({ email: emailSchema, code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from the email') }),
  z.object({ token: z.string().min(20).max(200) }),
]);

export const resendActivationSchema = z.object({ email: emailSchema }).merge(captchaSchema);

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Enter your password').max(128),
  })
  .merge(captchaSchema);
export type LoginInput = z.input<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema }).merge(captchaSchema);

export const resetPasswordSchema = z
  .object({ token: z.string().min(20).max(200), password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password'), password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

/** Public "Track application" [F13, BR-F13-01..03]. */
export const trackSchema = z
  .object({
    applicationNo: z
      .string()
      .trim()
      .transform((s) => s.toUpperCase())
      .pipe(z.string().regex(APPLICATION_NO_PATTERN, 'Enter the application number in the format WAS/CRB/2026/000125')),
    dob: z.string().min(1, 'Enter the applicant’s date of birth'),
  })
  .merge(captchaSchema)
  .superRefine((v, ctx) => {
    if (!parseDate(v.dob)) ctx.addIssue({ code: 'custom', path: ['dob'], message: 'Enter a real date in the format DD-MM-YYYY' });
  });

export type Role = 'APPLICANT' | 'OFFICER';

/** Shape of GET /me. */
export type Me = {
  id: string;
  email: string;
  role: Role;
  firstName: string;
  fullName: string;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  mustChangePassword: boolean;
  profileComplete: boolean;
  mission?: { id: string; name: string; city: string; timezone: string } | null;
  designation?: string | null;
};
