import { z } from 'zod';

/** Named patterns used by the dynamic form schema (PRD §9.3) and fixed forms. */
export const PATTERNS = {
  /** Letters (any script), spaces, dot, apostrophe, hyphen. */
  name: /^[\p{L}][\p{L} .'-]*$/u,
  /** Default passport pattern [CONFIG]: 6–9 uppercase letters/digits. */
  passport: /^[A-Z0-9]{6,9}$/,
  /** Alphanumeric plus "/" and "-" (e.g. MHA registration number). */
  reference: /^[A-Za-z0-9/-]+$/,
  /** Indian PIN code. */
  pin: /^[1-9][0-9]{5}$/,
  /** Address line: at least one letter (rejects "22 22"). */
  addressLine: /\p{L}/u,
} as const;

export type PatternName = keyof typeof PATTERNS;

/** Password policy [BR-A1-03]. Returns the list of unmet rules for the live checklist. */
export const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (p: string) => p.length >= 8 },
  { id: 'upper', label: 'An uppercase letter', test: (p: string) => /[A-Z]/.test(p) },
  { id: 'lower', label: 'A lowercase letter', test: (p: string) => /[a-z]/.test(p) },
  { id: 'number', label: 'A number', test: (p: string) => /[0-9]/.test(p) },
  { id: 'special', label: 'A special character', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
] as const;

export const passwordSchema = z
  .string()
  .max(128, 'Password is too long')
  .superRefine((p, ctx) => {
    const unmet = PASSWORD_RULES.filter((r) => !r.test(p));
    if (unmet.length) {
      ctx.addIssue({
        code: 'custom',
        message: `Password needs: ${unmet.map((r) => r.label.toLowerCase()).join(', ')}`,
      });
    }
  });

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(50, 'Use 50 characters or fewer')
  .regex(PATTERNS.name, "Use letters, spaces, full stops, apostrophes or hyphens only");

export const addressLine1Schema = z
  .string()
  .trim()
  .min(5, 'Enter at least 5 characters')
  .max(100, 'Use 100 characters or fewer')
  .regex(PATTERNS.addressLine, 'Address must contain letters');
