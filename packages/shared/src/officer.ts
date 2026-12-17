import { z } from 'zod';
import type { DocumentRequirementInfo, UploadedDocument } from './applications';
import type { FormData, FormSchema } from './forms';
import type { ApplicationStatus } from './status';

/** Officer queue tabs (PRD §8.3). */
export const OFFICER_TABS = {
  new: { label: 'New', statuses: ['ASSIGNED'] },
  resubmitted: { label: 'Resubmitted', statuses: ['RESUBMITTED'] },
  scrutiny: { label: 'Under scrutiny', statuses: ['UNDER_SCRUTINY'] },
  'with-applicant': { label: 'With applicant', statuses: ['OBJECTION_RAISED'] },
  approved: { label: 'Approved', statuses: ['APPROVED', 'APPOINTMENT_BOOKED'] },
  rejected: { label: 'Rejected', statuses: ['REJECTED'] },
  all: { label: 'All', statuses: null },
} as const satisfies Record<string, { label: string; statuses: readonly ApplicationStatus[] | null }>;
export type OfficerTab = keyof typeof OFFICER_TABS;

/** "Z1234567" → "****4567" – officers see only the last 4 characters in lists [BR-M1-03]. */
export const maskPassport = (p: string) => (p.length <= 4 ? p : `${'*'.repeat(p.length - 4)}${p.slice(-4)}`);

export type OfficerQueueItem = {
  id: string;
  applicationNo: string;
  applicant: string;
  passportMasked: string;
  service: string;
  receivedOn: string | null;
  lastAction: string;
  daysWaiting: number;
  status: ApplicationStatus;
};

export type OfficerDashboard = {
  mission: { id: string; name: string; city: string; timezone: string };
  cards: { new: number; resubmitted: number; scrutiny: number; withApplicant: number; approvedThisMonth: number; rejectedThisMonth: number };
  queue: OfficerQueueItem[];
  ageBuckets: { label: string; count: number }[];
  todaysAppointments: { time: string; applicant: string; applicationNo: string; applicationId: string }[];
};

export type OfficerQueue = { items: OfficerQueueItem[]; counts: Record<OfficerTab, number>; total: number; services: { id: string; name: string }[] };

export type OfficerDocument = UploadedDocument & { versionNo: number; change: 'new' | 'replaced' | 'unchanged' };

export type OfficerHistoryEntry = {
  at: string;
  kind: 'status' | 'note';
  label: string;
  by: string;
  publicRemarks: string | null;
  internalRemarks: string | null;
};

export type OfficerApplicationDetail = {
  id: string;
  applicationNo: string;
  status: ApplicationStatus;
  service: { code: string; name: string };
  mission: { name: string; timezone: string };
  receivedAt: string | null;
  currentVersion: number;
  applicant: {
    name: string;
    passportNo: string;
    dob: string;
    email: string;
    mobile: string;
    nationality: string;
    gender: string | null;
    placeOfBirth: string | null;
    occupation: string | null;
    fatherName: string | null;
    motherName: string | null;
    currentAddress: string;
    permanentAddressIndia: string;
  };
  formSchema: FormSchema;
  formData: FormData;
  /** Previous version's form, when resubmitted (compare view, F2) */
  previousFormData: FormData | null;
  requirements: DocumentRequirementInfo[];
  documents: OfficerDocument[];
  history: OfficerHistoryEntry[];
  /** Why each action is not available now (null = allowed) [BR-O3-06] */
  actions: { approve: string | null; reject: string | null; objection: string | null };
  nextInQueue: { id: string; applicationNo: string } | null;
};

/** Raise objection (PRD §8.4): public remarks ≥ 10 characters [BR-O3-02], optional flags and internal remarks. */
export const objectionSchema = z.object({
  remarks: z.string().trim().min(10, 'Write at least 10 characters for the applicant').max(1000),
  flaggedFields: z.array(z.string().max(60)).max(60).default([]),
  flaggedDocuments: z.array(z.string().max(60)).max(30).default([]),
  internalRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type ObjectionInput = z.input<typeof objectionSchema>;

/** Reject: reason + remarks are both required [BR-O3-05]. */
export const rejectSchema = z.object({
  reasonCode: z.string().min(1, 'Choose a reason'),
  remarks: z.string().trim().min(10, 'Write at least 10 characters explaining the decision').max(1000),
  internalRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const approveSchema = z.object({
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  internalRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const noteSchema = z.object({ text: z.string().trim().min(2, 'Write the note').max(1000) });
