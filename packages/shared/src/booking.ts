import type { ApplicationStatus } from './status';

/**
 * Appointment slots (PRD §7.12). Slots are defined in Mission local time ("09:30") and stored as UTC instants,
 * so they stay correct across daylight-saving changes.
 */

/** Minutes the zone is ahead of UTC at a given instant (EST → -300, EDT → -240, IST → 330). */
export function tzOffsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** "2026-12-21" + "09:30" in America/New_York → the UTC instant. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - tzOffsetMinutes(new Date(guess), timeZone) * 60000;
  const second = guess - tzOffsetMinutes(new Date(t), timeZone) * 60000;
  if (second !== t) t = second;
  return new Date(t);
}

/** Local calendar date ("YYYY-MM-DD") of an instant in a zone. */
export const localDate = (at: Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

/** "09:30" local time of an instant. */
export const localTime = (at: Date, timeZone: string) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);

/** Short zone name at an instant ("EST", "EDT", "GMT+5:30"). */
export const zoneName = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? '';

/** ISO weekday 1 (Mon) … 7 (Sun) of a calendar date. */
export const isoWeekday = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const fromMinutes = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

export type SlotTemplateDef = { weekday: number; startTime: string; endTime: string; slotMinutes: number; capacity: number };
export type SlotBlockDef = { date: string; startTime: string | null; endTime: string | null; reason: string };
export type GeneratedSlot = { date: string; start: Date; end: Date; startLocal: string; endLocal: string; capacity: number };

/**
 * All bookable slots for a Mission between two local dates (inclusive): working days only, templates split into
 * slotMinutes pieces, full-day and partial blocks removed. Slots starting before `earliest` are left out.
 */
export function generateSlots(opts: {
  from: string;
  to: string;
  timeZone: string;
  workingDays: number[];
  templates: SlotTemplateDef[];
  blocks: SlotBlockDef[];
  earliest?: Date;
}): { slots: GeneratedSlot[]; closed: Record<string, string> } {
  const slots: GeneratedSlot[] = [];
  const closed: Record<string, string> = {};
  for (let date = opts.from; date <= opts.to; date = addDays(date, 1)) {
    const wd = isoWeekday(date);
    const dayBlocks = opts.blocks.filter((b) => b.date === date);
    const fullBlock = dayBlocks.find((b) => !b.startTime);
    if (!opts.workingDays.includes(wd)) {
      closed[date] = 'Closed';
      continue;
    }
    if (fullBlock) {
      closed[date] = fullBlock.reason;
      continue;
    }
    for (const t of opts.templates.filter((x) => x.weekday === wd)) {
      for (let s = toMinutes(t.startTime); s + t.slotMinutes <= toMinutes(t.endTime); s += t.slotMinutes) {
        const startLocal = fromMinutes(s);
        const endLocal = fromMinutes(s + t.slotMinutes);
        const blocked = dayBlocks.some((b) => b.startTime && b.endTime && toMinutes(b.startTime) < s + t.slotMinutes && toMinutes(b.endTime) > s);
        if (blocked) continue;
        const start = zonedToUtc(date, startLocal, opts.timeZone);
        if (opts.earliest && start < opts.earliest) continue;
        slots.push({ date, start, end: zonedToUtc(date, endLocal, opts.timeZone), startLocal, endLocal, capacity: t.capacity });
      }
    }
  }
  return { slots, closed };
}

/** "Few left" when 20% or fewer seats remain (PRD §7.12). */
export const isLimited = (left: number, capacity: number) => left > 0 && left <= Math.max(1, Math.floor(capacity * 0.2));

// ───────────────────────── API shapes ─────────────────────────

export type AvailabilitySlot = { start: string; end: string; label: string; seatsLeft: number; capacity: number };
export type AvailabilityDay = { date: string; state: 'available' | 'limited' | 'full' | 'closed' | 'past'; reason?: string; seatsLeft: number; slots: AvailabilitySlot[] };
export type Availability = {
  mission: { id: string; name: string; address: string; timezone: string; zone: string };
  from: string;
  to: string;
  days: AvailabilityDay[];
};

export type AppointmentInfo = {
  id: string;
  applicationId: string;
  applicationNo: string;
  service: string;
  mission: { name: string; address: string; timezone: string };
  start: string;
  end: string;
  /** "Mon 21 Dec 2026, 09:30 – 10:00 EST" in Mission time */
  label: string;
  status: 'BOOKED' | 'CANCELLED' | 'RESCHEDULED';
  rescheduleCount: number;
  /** Why it can no longer be changed (null = can reschedule/cancel) [BR-F5-02/03] */
  changeBlocked: string | null;
  reschedulesLeft: number;
  receiptId: string | null;
};

export type ReceiptListItem = {
  id: string;
  type: 'ACKNOWLEDGEMENT' | 'APPOINTMENT';
  status: 'VALID' | 'SUPERSEDED' | 'CANCELLED';
  issuedAt: string;
  downloads: number;
};
export type ReceiptsByApplication = { applicationId: string; applicationNo: string; service: string; status: ApplicationStatus; receipts: ReceiptListItem[] }[];
