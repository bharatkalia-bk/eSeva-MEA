/** Application statuses for Phase 1 (PRD §6.1, subset of SOW §6). */
export const APPLICATION_STATUSES = [
  'SAVED',
  'SUBMITTED',
  'ASSIGNED',
  'UNDER_SCRUTINY',
  'OBJECTION_RAISED',
  'RESUBMITTED',
  'APPROVED',
  'REJECTED',
  'APPOINTMENT_BOOKED',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Label shown to users (status is never conveyed by colour alone). */
export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  SAVED: 'Saved, not submitted',
  SUBMITTED: 'Submitted',
  ASSIGNED: 'Assigned',
  UNDER_SCRUTINY: 'Under scrutiny',
  OBJECTION_RAISED: 'Objection raised',
  RESUBMITTED: 'Resubmitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  APPOINTMENT_BOOKED: 'Appointment booked',
};

export type ChipTone = 'neutral' | 'info' | 'warning' | 'success' | 'error';

/** Chip colour group per status (PRD §6.3). */
export const STATUS_TONE: Record<ApplicationStatus, ChipTone> = {
  SAVED: 'neutral',
  SUBMITTED: 'info',
  ASSIGNED: 'info',
  UNDER_SCRUTINY: 'info',
  RESUBMITTED: 'info',
  OBJECTION_RAISED: 'warning',
  APPROVED: 'success',
  APPOINTMENT_BOOKED: 'success',
  REJECTED: 'error',
};

/** Dashboard card groupings (BR-A3-03 / BR-A3-04). */
export const UNDER_PROCESS: readonly ApplicationStatus[] = ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'RESUBMITTED'];
export const APPROVED_GROUP: readonly ApplicationStatus[] = ['APPROVED', 'APPOINTMENT_BOOKED'];
export const FINAL_STATUSES: readonly ApplicationStatus[] = ['REJECTED'];

export type WorkflowAction =
  | 'SUBMIT'
  | 'AUTO_ASSIGN'
  | 'OPEN'
  | 'APPROVE'
  | 'REJECT'
  | 'RAISE_OBJECTION'
  | 'RESUBMIT'
  | 'BOOK'
  | 'CANCEL_BOOKING';

/** Allowed transitions (PRD §6.2). Anything else must be refused with HTTP 409. */
export const TRANSITIONS: Record<WorkflowAction, { from: readonly ApplicationStatus[]; to: ApplicationStatus }> = {
  SUBMIT: { from: ['SAVED'], to: 'SUBMITTED' },
  AUTO_ASSIGN: { from: ['SUBMITTED'], to: 'ASSIGNED' },
  OPEN: { from: ['ASSIGNED', 'RESUBMITTED'], to: 'UNDER_SCRUTINY' },
  APPROVE: { from: ['UNDER_SCRUTINY'], to: 'APPROVED' },
  REJECT: { from: ['UNDER_SCRUTINY'], to: 'REJECTED' },
  RAISE_OBJECTION: { from: ['UNDER_SCRUTINY'], to: 'OBJECTION_RAISED' },
  RESUBMIT: { from: ['OBJECTION_RAISED'], to: 'RESUBMITTED' },
  BOOK: { from: ['APPROVED'], to: 'APPOINTMENT_BOOKED' },
  CANCEL_BOOKING: { from: ['APPOINTMENT_BOOKED'], to: 'APPROVED' },
};

/** Returns the next status, or null when the action is not allowed from `from`. */
export function nextStatus(from: ApplicationStatus, action: WorkflowAction): ApplicationStatus | null {
  const rule = TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}
