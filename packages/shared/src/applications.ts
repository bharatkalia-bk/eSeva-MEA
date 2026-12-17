import type { FormData, FormSchema } from './forms';
import type { AppointmentInfo } from './booking';
import type { ApplicationStatus } from './status';

/** My Applications tabs (PRD §7.9). */
export const APPLICATION_TABS = {
  all: { label: 'All', statuses: null },
  'action-required': { label: 'Action required', statuses: ['OBJECTION_RAISED', 'APPROVED'] },
  drafts: { label: 'Drafts', statuses: ['SAVED'] },
  'in-progress': { label: 'In progress', statuses: ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'RESUBMITTED'] },
  approved: { label: 'Approved', statuses: ['APPROVED', 'APPOINTMENT_BOOKED'] },
  rejected: { label: 'Rejected', statuses: ['REJECTED'] },
} as const satisfies Record<string, { label: string; statuses: readonly ApplicationStatus[] | null }>;
export type ApplicationTab = keyof typeof APPLICATION_TABS;

export type NextAction = 'CONTINUE' | 'RESPOND' | 'BOOK' | 'VIEW';

/** Next action button per status (PRD §7.9). */
export function nextActionFor(status: ApplicationStatus): NextAction {
  return status === 'SAVED' ? 'CONTINUE' : status === 'OBJECTION_RAISED' ? 'RESPOND' : status === 'APPROVED' ? 'BOOK' : 'VIEW';
}

export type ApplicationListItem = {
  id: string;
  applicationNo: string;
  service: string;
  mission: string;
  submittedOn: string | null;
  updatedOn: string;
  status: ApplicationStatus;
  nextAction: NextAction;
};

export type ApplicationList = {
  items: ApplicationListItem[];
  counts: Record<ApplicationTab, number>;
  total: number;
  page: number;
  pageSize: number;
  services: { id: string; name: string }[];
};

export type DocumentRequirementInfo = {
  id: string;
  code: string;
  name: string;
  instruction: string;
  mandatory: boolean;
  maxSizeMb: number;
  allowedTypes: string[];
};

export type UploadedDocument = {
  id: string;
  requirementId: string;
  fileId: string;
  originalName: string;
  sizeBytes: number;
  pages: number | null;
  uploadedAt: string;
  /** Uploaded in an objection response that has not been resubmitted yet */
  pending?: boolean;
};

export type TimelineEntry = { at: string; status: ApplicationStatus; label: string; by: 'You' | 'Consular officer' | 'eSeva'; remarks: string | null };

export type ApplicationDetail = {
  id: string;
  applicationNo: string;
  status: ApplicationStatus;
  service: { id: string; code: string; name: string };
  mission: { id: string; code: string; name: string; address: string; workingHours: string; timezone: string };
  missionServiceId: string;
  fee: { amount: number; currency: string; atSubmission: boolean };
  submittedAt: string | null;
  updatedAt: string;
  createdAt: string;
  currentVersion: number;
  formSchema: FormSchema;
  formData: FormData;
  requirements: DocumentRequirementInfo[];
  documents: UploadedDocument[];
  timeline: TimelineEntry[];
  applicant: { name: string; passportNo: string; dob: string; email: string; mobile: string; nationality: string };
  /** For the "I am the father / mother" pre-fill (PRD §7.8 step 2) */
  prefill: { name: string; nationality: string; passportNo: string; passportIssueDate: string; passportIssuePlace: string; passportExpiryDate: string; presentAddress: string; permanentAddressIndia: string };
  editable: boolean;
  /** Respond screen only: the response version being prepared and whether anything changed yet [BR-A7-04] */
  response: { version: number; changed: boolean } | null;
  draftExpiresInDays: number | null;
  /** Latest objection (public remarks only) when status is OBJECTION_RAISED */
  objection: { raisedAt: string; remarks: string; flaggedFields: string[]; flaggedDocuments: string[] } | null;
  receipts: { id: string; type: 'ACKNOWLEDGEMENT' | 'APPOINTMENT'; fileId: string | null; issuedAt: string; status: 'VALID' | 'SUPERSEDED' | 'CANCELLED' }[];
  /** The booked appointment, if any (PRD §7.12) */
  appointment: AppointmentInfo | null;
};

/** Days before an unsubmitted draft is deleted, and when the reminder is sent [BR-A4-08, CONFIG]. */
export const DRAFT_REMINDER_DAYS_BEFORE = 7;
