import type { DocumentRequirementInfo, FormSchema } from '@eseva/shared';

/** GET /mission-services/:id – the service information panel (PRD §7.8 step 1). */
export type MissionServiceInfo = {
  id: string;
  service: { id: string; code: string; name: string; description: string; eligibility: string };
  mission: { id: string; countryId: string; code: string; name: string; city: string; address: string; workingHours: string; timezone: string };
  feeAmount: number;
  feeCurrency: string;
  approvalLevels: number;
  instructions: string | null;
  bookingWindowDays: number;
  documents: DocumentRequirementInfo[];
  formSchema: { id: string; version: number; schema: FormSchema } | null;
};

export const fmtSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Removes "[to be confirmed with MEA]" notes from seeded placeholder text. */
export const clean = (s: string | null | undefined) => (s ?? '').replace(/\s*\[to be confirmed with MEA\]/g, '');
