import type { ApplicationStatus } from './status';

/** Shapes returned by the applicant dashboard API (PRD §7.7, DESIGN_SPEC §4). */
export type DashboardSummary = { total: number; underProcess: number; approved: number; objected: number; rejected: number };

export type ActionItem =
  | { type: 'OBJECTION'; applicationId: string; applicationNo: string; service: string; missionCity: string; remark: string }
  | { type: 'BOOK_APPOINTMENT'; applicationId: string; applicationNo: string; service: string; mission: string; hours: string }
  | { type: 'APPOINTMENT_BOOKED'; applicationId: string; applicationNo: string; service: string; mission: string; slotStart: string; timezone: string }
  | { type: 'SUBMIT_DRAFT'; applicationId: string; applicationNo: string; service: string; mission: string; daysLeft: number }
  | { type: 'PASSPORT_EXPIRY'; expiryDate: string; expired: boolean };

export type JourneyStep = { label: string; state: 'done' | 'current' | 'pending' | 'warning'; date?: string };
export type Journey = { applicationNo: string; steps: JourneyStep[] } | null;

export type RecentApplication = {
  id: string;
  applicationNo: string;
  service: string;
  submittedOn: string | null;
  updatedOn: string;
  status: ApplicationStatus;
};

export type DashboardNotices = {
  mission: { id: string; name: string } | null;
  notices: { id: string; title: string; body: string; important: boolean; date: string }[];
};

export type Dashboard = {
  summary: DashboardSummary;
  actionItems: ActionItem[];
  journey: Journey;
  recent: RecentApplication[];
  notices: DashboardNotices;
  canApply: { ok: boolean; reason?: string };
  /** Number of applications needing the applicant (sidebar badge) */
  needsAction: number;
};

/** Days before an unsubmitted draft is deleted [BR-A4-08, CONFIG]. */
export const DRAFT_RETENTION_DAYS = 30;
