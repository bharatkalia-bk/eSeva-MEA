import { describe, expect, it } from 'vitest';
import { cleanFormData, validateForm, type FormSchema } from './forms';

const schema: FormSchema = {
  sections: [
    {
      id: 's',
      title: 'S',
      fields: [
        { id: 'name', label: 'Child name', type: 'text', required: true, pattern: 'name', maxLength: 10 },
        { id: 'dob', label: 'Date of birth', type: 'date', required: true, rules: ['notFuture'] },
        { id: 'gender', label: 'Gender', type: 'select', options: ['Male', 'Female'], required: true },
        { id: 'issue', label: 'Issue date', type: 'date', rules: ['past'] },
        { id: 'expiry', label: 'Expiry date', type: 'date', rules: [{ after: 'issue' }] },
        { id: 'reason', label: 'Reason', type: 'select', options: ['Lost', 'Other'] },
        { id: 'remarks', label: 'Remarks', type: 'textarea', rules: [{ requiredIf: { field: 'reason', equals: 'Other' } }] },
        { id: 'country', label: 'Country', type: 'select', options: 'country' },
        { id: 'pp', label: 'Passport', type: 'text', pattern: 'passport' },
      ],
    },
  ],
};

describe('dynamic form validation (PRD §9.3)', () => {
  it('requires fields on a full check but not on a draft save [BR-A4-05]', () => {
    expect(Object.keys(validateForm(schema, {}))).toEqual(['name', 'dob', 'gender']);
    expect(validateForm(schema, {}, { partial: true })).toEqual({});
  });

  it('checks patterns, lengths, options and dates', () => {
    const e = validateForm(schema, { name: 'Ann3', dob: '31-02-2020', gender: 'X', issue: '01-01-2099', expiry: '01-01-2000', country: 'Atlantis' });
    expect(e.name).toMatch(/letters/);
    expect(e.dob).toMatch(/real date/);
    expect(e.gender).toMatch(/options/);
    expect(e.issue).toMatch(/past/);
    expect(e.expiry).toMatch(/after issue date/);
    expect(e.country).toMatch(/options/);
    expect(validateForm(schema, { name: 'Abcdefghijkl' }, { partial: true }).name).toMatch(/10 characters/);
  });

  it('applies requiredIf rules', () => {
    const base = { name: 'Ann', dob: '01-01-2020', gender: 'Female' };
    expect(validateForm(schema, { ...base, reason: 'Other' }).remarks).toMatch(/Enter remarks/);
    expect(validateForm(schema, { ...base, reason: 'Lost' }).remarks).toBeUndefined();
  });

  it('accepts a valid form and normalises passport numbers', () => {
    const data = cleanFormData(schema, { name: ' Ann ', dob: '01-01-2020', gender: 'Female', country: 'India', pp: 'z 123 4567', extra: 'x' });
    expect(data).toEqual({ name: 'Ann', dob: '01-01-2020', gender: 'Female', country: 'India', pp: 'Z1234567' });
    expect(validateForm(schema, data)).toEqual({});
  });

  it('rejects fields the schema does not know', () => {
    expect(validateForm(schema, { hack: '1' }, { partial: true }).hack).toBe('Unknown field');
  });
});
