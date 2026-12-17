import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUSES,
  TRANSITIONS,
  addressLine1Schema,
  formatApplicationNo,
  nameSchema,
  nextStatus,
  passwordSchema,
  STATUS_LABEL,
  STATUS_TONE,
} from './index';

describe('workflow transitions', () => {
  it('follows the PRD happy path', () => {
    expect(nextStatus('SAVED', 'SUBMIT')).toBe('SUBMITTED');
    expect(nextStatus('SUBMITTED', 'AUTO_ASSIGN')).toBe('ASSIGNED');
    expect(nextStatus('ASSIGNED', 'OPEN')).toBe('UNDER_SCRUTINY');
    expect(nextStatus('UNDER_SCRUTINY', 'APPROVE')).toBe('APPROVED');
    expect(nextStatus('APPROVED', 'BOOK')).toBe('APPOINTMENT_BOOKED');
    expect(nextStatus('APPOINTMENT_BOOKED', 'CANCEL_BOOKING')).toBe('APPROVED');
  });

  it('supports the objection loop', () => {
    expect(nextStatus('UNDER_SCRUTINY', 'RAISE_OBJECTION')).toBe('OBJECTION_RAISED');
    expect(nextStatus('OBJECTION_RAISED', 'RESUBMIT')).toBe('RESUBMITTED');
    expect(nextStatus('RESUBMITTED', 'OPEN')).toBe('UNDER_SCRUTINY');
  });

  it('refuses officer actions while an objection is open [BR-O3-06]', () => {
    expect(nextStatus('OBJECTION_RAISED', 'APPROVE')).toBeNull();
    expect(nextStatus('OBJECTION_RAISED', 'REJECT')).toBeNull();
  });

  it('treats rejection as final [BR-O3-05]', () => {
    for (const action of Object.keys(TRANSITIONS) as (keyof typeof TRANSITIONS)[]) {
      expect(nextStatus('REJECTED', action)).toBeNull();
    }
  });

  it('labels and colours every status', () => {
    for (const s of APPLICATION_STATUSES) {
      expect(STATUS_LABEL[s]).toBeTruthy();
      expect(STATUS_TONE[s]).toBeTruthy();
    }
  });
});

describe('application number', () => {
  it('pads the running number', () => {
    expect(formatApplicationNo('was', 'crb', 2026, 125)).toBe('WAS/CRB/2026/000125');
  });
  it('rejects out-of-range numbers', () => {
    expect(() => formatApplicationNo('WAS', 'CRB', 2026, 0)).toThrow();
    expect(() => formatApplicationNo('WAS', 'CRB', 2026, 1_000_000)).toThrow();
  });
});

describe('validation', () => {
  it('enforces the password policy [BR-A1-03]', () => {
    expect(passwordSchema.safeParse('Applicant@123').success).toBe(true);
    expect(passwordSchema.safeParse('applicant123').success).toBe(false);
  });
  it('accepts real names and rejects digits', () => {
    expect(nameSchema.safeParse("Anne-Marie O'Neil").success).toBe(true);
    expect(nameSchema.safeParse('Bharat 2').success).toBe(false);
  });
  it('rejects "22 22" style addresses', () => {
    expect(addressLine1Schema.safeParse('22 22').success).toBe(false);
    expect(addressLine1Schema.safeParse('2107 Massachusetts Ave NW').success).toBe(true);
  });
});
