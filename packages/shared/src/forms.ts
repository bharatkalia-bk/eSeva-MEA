import { getCountries } from 'libphonenumber-js/min';
import { parseDate } from './auth';
import { GENDERS, INDIAN_STATES } from './profile';
import { PATTERNS, type PatternName } from './validation';

/** Dynamic service form schema (PRD §9.3). Stored in ServiceFormSchema.schema; drives the form and server validation. */
export type FieldRule = 'notFuture' | 'past' | { after: string } | { requiredIf: { field: string; equals: string } };
export type NamedList = 'country' | 'nationality' | 'gender' | 'indianState';
export type FormFieldDef = {
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'select' | 'radio' | 'checkbox' | 'email' | 'phone';
  required?: boolean;
  maxLength?: number;
  pattern?: PatternName;
  options?: string[] | NamedList;
  hint?: string;
  rules?: FieldRule[];
};
export type FormSectionDef = { id: string; title: string; prefillControl?: boolean; fields: FormFieldDef[] };
export type FormSchema = { sections: FormSectionDef[] };
export type FormData = Record<string, string>;

const regionNames = /* @__PURE__ */ (() => (typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null))();

/** Country names (English), sorted, India first – shared so web and API agree on valid values. */
export const COUNTRY_NAMES: string[] = /* @__PURE__ */ (() => {
  const names = getCountries()
    .map((iso) => regionNames?.of(iso) ?? iso)
    .filter((n, i, a) => a.indexOf(n) === i)
    .sort((a, b) => a.localeCompare(b));
  return ['India', ...names.filter((n) => n !== 'India')];
})();

export function resolveOptions(options: FormFieldDef['options']): string[] {
  if (!options) return [];
  if (Array.isArray(options)) return options;
  switch (options) {
    case 'country':
    case 'nationality':
      return COUNTRY_NAMES;
    case 'gender':
      return [...GENDERS];
    case 'indianState':
      return [...INDIAN_STATES];
  }
}

const PATTERN_MESSAGES: Record<PatternName, string> = {
  name: 'Use letters, spaces, full stops, apostrophes or hyphens only',
  passport: 'Enter a passport number of 6 to 9 letters and numbers',
  reference: 'Use letters, numbers, “/” and “-” only',
  pin: 'Enter a 6-digit PIN code',
  addressLine: 'This must contain letters',
};

export const allFields = (schema: FormSchema) => schema.sections.flatMap((s) => s.fields);

/** Is the field required, taking requiredIf rules into account? */
export function isRequired(f: FormFieldDef, data: FormData) {
  if (f.required) return true;
  return (f.rules ?? []).some((r) => typeof r === 'object' && 'requiredIf' in r && data[r.requiredIf.field] === r.requiredIf.equals);
}

/**
 * Validates form data against the schema.
 * `partial` (draft save) checks only the values that were filled in; a full check also enforces
 * required fields [BR-A4-05]. Returns { fieldId: message }; empty when valid.
 */
export function validateForm(schema: FormSchema, data: FormData, opts: { partial?: boolean } = {}): Record<string, string> {
  const errors: Record<string, string> = {};
  const today = new Date().toISOString().slice(0, 10);
  const fields = allFields(schema);
  const known = new Set(fields.map((f) => f.id));

  for (const f of fields) {
    const raw = data[f.id];
    const v = typeof raw === 'string' ? raw.trim() : raw === undefined || raw === null ? '' : String(raw);
    if (!v) {
      if (!opts.partial && isRequired(f, data)) errors[f.id] = f.type === 'select' || f.type === 'radio' ? `Choose ${lower(f.label)}` : `Enter ${lower(f.label)}`;
      continue;
    }
    if (f.maxLength && v.length > f.maxLength) {
      errors[f.id] = `Use ${f.maxLength} characters or fewer`;
      continue;
    }
    if (f.pattern) {
      const value = f.pattern === 'passport' ? v.toUpperCase().replace(/\s+/g, '') : v;
      if (!PATTERNS[f.pattern].test(value)) {
        errors[f.id] = PATTERN_MESSAGES[f.pattern];
        continue;
      }
    }
    if ((f.type === 'select' || f.type === 'radio') && f.options && !resolveOptions(f.options).includes(v)) {
      errors[f.id] = 'Choose one of the options';
      continue;
    }
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      errors[f.id] = 'Enter an email address in the format name@example.com';
      continue;
    }
    if (f.type === 'date') {
      const iso = parseDate(v);
      if (!iso) {
        errors[f.id] = 'Enter a real date in the format DD-MM-YYYY';
        continue;
      }
      for (const r of f.rules ?? []) {
        if ((r === 'notFuture' && iso > today) || (r === 'past' && iso >= today)) {
          errors[f.id] = r === 'past' ? 'The date must be in the past' : 'The date cannot be in the future';
        } else if (typeof r === 'object' && 'after' in r) {
          const other = parseDate(data[r.after] ?? '');
          const otherLabel = fields.find((x) => x.id === r.after)?.label ?? 'the earlier date';
          if (other && iso <= other) errors[f.id] = `Must be after ${lower(otherLabel)}`;
        }
      }
    }
  }
  for (const k of Object.keys(data)) if (!known.has(k)) errors[k] = 'Unknown field';
  return errors;
}

/** Keeps only fields the schema knows, trimmed; normalises passport numbers. */
export function cleanFormData(schema: FormSchema, data: Record<string, unknown>): FormData {
  const out: FormData = {};
  for (const f of allFields(schema)) {
    const v = data[f.id];
    if (v === undefined || v === null) continue;
    let s = String(v).trim();
    if (f.pattern === 'passport') s = s.toUpperCase().replace(/\s+/g, '');
    if (s) out[f.id] = s;
  }
  return out;
}

function lower(label: string) {
  return label.charAt(0).toLowerCase() + label.slice(1);
}
