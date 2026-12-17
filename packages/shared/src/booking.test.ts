import { describe, expect, it } from 'vitest';
import { generateSlots, isLimited, isoWeekday, localDate, localTime, tzOffsetMinutes, zonedToUtc, zoneName } from './booking';

const NY = 'America/New_York';
const WAS = {
  timeZone: NY,
  workingDays: [1, 2, 3, 4, 5],
  templates: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startTime: '09:30', endTime: '12:30', slotMinutes: 30, capacity: 5 })),
  blocks: [{ date: '2026-12-25', startTime: null, endTime: null, reason: 'Christmas' }],
};

describe('time zones', () => {
  it('converts Mission local time to UTC in winter and summer', () => {
    expect(zonedToUtc('2026-12-21', '09:30', NY).toISOString()).toBe('2026-12-21T14:30:00.000Z'); // EST
    expect(zonedToUtc('2027-07-01', '09:30', NY).toISOString()).toBe('2027-07-01T13:30:00.000Z'); // EDT
    expect(zonedToUtc('2026-12-21', '09:30', 'Asia/Kolkata').toISOString()).toBe('2026-12-21T04:00:00.000Z');
    expect(tzOffsetMinutes(new Date('2026-12-21T12:00:00Z'), NY)).toBe(-300);
  });

  it('handles the daylight-saving change (Sunday 14 Mar 2027)', () => {
    expect(zonedToUtc('2027-03-12', '09:30', NY).toISOString()).toBe('2027-03-12T14:30:00.000Z'); // Fri, EST
    expect(zonedToUtc('2027-03-15', '09:30', NY).toISOString()).toBe('2027-03-15T13:30:00.000Z'); // Mon, EDT
    expect(zonedToUtc('2027-03-14', '03:30', NY).toISOString()).toBe('2027-03-14T07:30:00.000Z'); // just after the jump
    expect(zoneName(new Date('2027-03-12T14:30:00Z'), NY)).toBe('EST');
    expect(zoneName(new Date('2027-03-15T13:30:00Z'), NY)).toBe('EDT');
  });

  it('reads local date and time back', () => {
    const t = new Date('2026-12-22T03:30:00Z'); // 21 Dec 22:30 in New York
    expect(localDate(t, NY)).toBe('2026-12-21');
    expect(localTime(t, NY)).toBe('22:30');
    expect(isoWeekday('2026-12-21')).toBe(1);
    expect(isoWeekday('2026-12-27')).toBe(7);
  });
});

describe('slot generation', () => {
  it('makes 6 half-hour slots per working day, none on weekends or 25 Dec', () => {
    const { slots, closed } = generateSlots({ ...WAS, from: '2026-12-21', to: '2026-12-27' });
    const byDay = (d: string) => slots.filter((s) => s.date === d);
    expect(byDay('2026-12-21').map((s) => `${s.startLocal}-${s.endLocal}`)).toEqual(['09:30-10:00', '10:00-10:30', '10:30-11:00', '11:00-11:30', '11:30-12:00', '12:00-12:30']);
    expect(byDay('2026-12-25')).toHaveLength(0);
    expect(closed).toEqual({ '2026-12-25': 'Christmas', '2026-12-26': 'Closed', '2026-12-27': 'Closed' });
    expect(slots).toHaveLength(4 * 6);
    expect(slots[0].start.toISOString()).toBe('2026-12-21T14:30:00.000Z');
  });

  it('drops slots overlapping a partial block and slots before the earliest time', () => {
    const { slots } = generateSlots({
      ...WAS,
      from: '2026-12-21',
      to: '2026-12-21',
      blocks: [{ date: '2026-12-21', startTime: '10:15', endTime: '11:00', reason: 'Staff meeting' }],
      earliest: new Date('2026-12-21T14:45:00Z'),
    });
    expect(slots.map((s) => s.startLocal)).toEqual(['11:00', '11:30', '12:00']);
  });

  it('“Few left” at 20% or less', () => {
    expect(isLimited(1, 5)).toBe(true);
    expect(isLimited(2, 5)).toBe(false);
    expect(isLimited(0, 5)).toBe(false);
    expect(isLimited(4, 20)).toBe(true);
  });
});
