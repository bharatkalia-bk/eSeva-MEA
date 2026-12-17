import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { zoneName, type ApplicationDetail, type Availability, type AvailabilityDay, type AvailabilitySlot } from '@eseva/shared';
import { api, ApiError, get, post } from '../api/client';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { StatusChip } from '../ui/StatusChip';
import { useToast } from '../ui/Toast';
import styles from './Booking.module.css';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const longDay = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Book or change an appointment `/applications/:id/book` (PRD §7.12): month calendar for the booking window,
 * the chosen day's slots with seats left in Mission time, then a confirmation panel.
 */
export function BookPage() {
  const { id } = useParams();
  const app = useQuery({ queryKey: ['application', id], queryFn: () => get<ApplicationDetail>(`/applications/${id}`), enabled: !!id });
  const missionId = app.data?.mission.id;
  const avail = useQuery({ queryKey: ['availability', missionId], queryFn: () => get<Availability>(`/missions/${missionId}/availability`), enabled: !!missionId });
  const [changing, setChanging] = useState(false);

  if (app.isLoading)
    return (
      <ApplicantPortal>
        <p role="status">Loading…</p>
      </ApplicantPortal>
    );
  if (!app.data)
    return (
      <ApplicantPortal>
        <h1 className={styles.h1}>Application not found</h1>
        <Link to="/applications">Back to My Applications</Link>
      </ApplicantPortal>
    );
  const a = app.data;
  const booked = a.status === 'APPOINTMENT_BOOKED' && a.appointment;
  const title = booked ? (changing ? 'Reschedule appointment' : 'Your appointment') : 'Book appointment';

  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <Link to={`/applications/${a.id}`}>{a.applicationNo}</Link> <span aria-hidden="true">›</span>{' '}
        <span aria-current="page">{title}</span>
      </nav>
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.h1}>{title}</h1>
          <p className={styles.sub}>
            {a.applicationNo} · {a.service.name} · {a.mission.name}
          </p>
        </div>
        <StatusChip status={a.status} />
      </div>

      {a.status !== 'APPROVED' && a.status !== 'APPOINTMENT_BOOKED' ? (
        <Panel>
          <p>Appointments can be booked only after the Mission approves the application.</p>
          <ButtonLink to={`/applications/${a.id}`}>View application</ButtonLink>
        </Panel>
      ) : booked && !changing ? (
        <CurrentAppointment app={a} onReschedule={() => setChanging(true)} />
      ) : avail.isLoading || !avail.data ? (
        <p role="status">Loading available dates…</p>
      ) : (
        <Picker app={a} availability={avail.data} mode={booked ? 'reschedule' : 'book'} onCancel={booked ? () => setChanging(false) : undefined} refetch={() => void avail.refetch()} />
      )}
    </ApplicantPortal>
  );
}

function CurrentAppointment({ app, onReschedule }: { app: ApplicationDetail; onReschedule: () => void }) {
  const ap = app.appointment!;
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await api('DELETE', `/applications/${app.id}/appointment`);
      setConfirm(false);
      await qc.invalidateQueries({ queryKey: ['application', app.id] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      await qc.invalidateQueries({ queryKey: ['availability'] });
      toast('Appointment cancelled. You can book a new one.');
    } catch (e) {
      setConfirm(false);
      setError(e instanceof ApiError ? e.message : 'The appointment could not be cancelled. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel aria-labelledby="appt-title">
      <div className={styles.current}>
        <Icon name="calendar" size={32} />
        <div>
          <h2 id="appt-title" className={styles.h2}>
            {ap.label}
          </h2>
          <p className={styles.sub}>{ap.mission.name}</p>
          <p>{ap.mission.address}</p>
          <p className={styles.bring}>Bring this receipt, your passport, the originals of all uploaded documents and the fee.</p>
        </div>
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        {ap.receiptId && (
          <a className={styles.download} href={`/api/v1/receipts/${ap.receiptId}/download`}>
            <Icon name="download" size={18} /> Download appointment receipt (PDF)
          </a>
        )}
        <Button
          variant="secondary"
          onClick={onReschedule}
          disabled={!!ap.changeBlocked || ap.reschedulesLeft === 0}
          disabledReason={ap.changeBlocked ?? (ap.reschedulesLeft === 0 ? 'You have used both reschedules. Cancel and book again, or contact the Mission.' : undefined)}
        >
          Reschedule
        </Button>
        <Button variant="danger" onClick={() => setConfirm(true)} disabled={!!ap.changeBlocked} disabledReason={ap.changeBlocked ?? undefined}>
          Cancel appointment
        </Button>
      </div>
      <p className={styles.muted}>
        {ap.changeBlocked ??
          `You can reschedule ${ap.reschedulesLeft} more time${ap.reschedulesLeft === 1 ? '' : 's'} or cancel up to 24 hours before the appointment.`}
      </p>

      <Modal
        open={confirm}
        title="Cancel this appointment?"
        tone="danger"
        onClose={() => setConfirm(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Keep appointment
            </Button>
            <Button variant="danger" onClick={() => void cancel()} disabled={busy}>
              {busy ? 'Cancelling…' : 'Cancel appointment'}
            </Button>
          </>
        }
      >
        <p>
          Cancel your appointment on <strong>{ap.label}</strong>? The seat is released at once and your appointment receipt will no longer be valid. You can book
          a new appointment afterwards.
        </p>
      </Modal>
    </Panel>
  );
}

function Picker({
  app,
  availability,
  mode,
  onCancel,
  refetch,
}: {
  app: ApplicationDetail;
  availability: Availability;
  mode: 'book' | 'reschedule';
  onCancel?: () => void;
  refetch: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const tz = availability.mission.timezone;
  const firstOpen = availability.days.find((d) => d.slots.some((s) => s.seatsLeft > 0))?.date ?? null;
  const [date, setDate] = useState<string | null>(firstOpen);
  const [slot, setSlot] = useState<AvailabilitySlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirmRef = useRef<HTMLDivElement>(null);
  const day = availability.days.find((d) => d.date === date) ?? null;

  useEffect(() => {
    if (slot) confirmRef.current?.focus();
  }, [slot]);

  const months = useMemo(() => {
    const byMonth = new Map<string, AvailabilityDay[]>();
    for (const d of availability.days) {
      const k = d.date.slice(0, 7);
      byMonth.set(k, [...(byMonth.get(k) ?? []), d]);
    }
    return [...byMonth.entries()];
  }, [availability]);

  const confirm = async () => {
    if (!slot) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'book') await post(`/applications/${app.id}/appointment`, { slotStart: slot.start });
      else await api('PUT', `/applications/${app.id}/appointment`, { slotStart: slot.start });
      await qc.invalidateQueries({ queryKey: ['application', app.id] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      await qc.invalidateQueries({ queryKey: ['availability'] });
      await qc.invalidateQueries({ queryKey: ['appointments'] });
      toast(mode === 'book' ? 'Appointment booked. The receipt has been emailed to you.' : 'Appointment rescheduled. A new receipt has been emailed to you.');
      onCancel?.();
      navigate(`/applications/${app.id}/book`, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The appointment could not be booked. Please try again.');
      setSlot(null);
      refetch();
    } finally {
      setBusy(false);
    }
  };

  const slotZone = (s: AvailabilitySlot) => zoneName(new Date(s.start), tz);

  return (
    <div className={styles.layout}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <Panel aria-labelledby="cal-title" className={styles.calendarPanel}>
        <h2 id="cal-title" className={styles.h2}>
          1. Choose a date
        </h2>
        <p className={styles.muted}>Dates in the next {availability.days.length - 1} days. Times are {availability.mission.name} local time.</p>
        <ul className={styles.legend} aria-label="Legend">
          <li>
            <span className={`${styles.swatch} ${styles.available}`} aria-hidden="true" /> Available
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.limited}`} aria-hidden="true" /> Few left
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.full}`} aria-hidden="true" /> Full
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.closed}`} aria-hidden="true" /> Closed
          </li>
        </ul>
        {months.map(([ym, days]) => (
          <Month key={ym} ym={ym} days={days} selected={date} onSelect={(d) => (setDate(d), setSlot(null))} />
        ))}
      </Panel>

      <div className={styles.side}>
        <Panel aria-labelledby="slots-title">
          <h2 id="slots-title" className={styles.h2}>
            2. Choose a time
          </h2>
          {!day ? (
            <p className={styles.muted}>Choose a date first.</p>
          ) : (
            <>
              <p className={styles.dayTitle}>{longDay(day.date)}</p>
              {day.slots.length === 0 ? (
                <p className={styles.muted}>{day.state === 'closed' ? `The Mission is closed (${day.reason}).` : 'No times are available on this day.'}</p>
              ) : (
                <ul className={styles.slots} aria-label={`Times on ${longDay(day.date)}`}>
                  {day.slots.map((s) => {
                    const full = s.seatsLeft === 0;
                    const text = `${s.label} ${slotZone(s)}`;
                    return (
                      <li key={s.start}>
                        <button
                          type="button"
                          className={`${styles.slot} ${slot?.start === s.start ? styles.slotSelected : ''}`}
                          disabled={full}
                          aria-pressed={slot?.start === s.start}
                          onClick={() => setSlot(s)}
                        >
                          <span className={styles.slotTime}>{text}</span>
                          <span className={styles.slotSeats}>{full ? 'Full' : `${s.seatsLeft} seat${s.seatsLeft === 1 ? '' : 's'} left`}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Panel>

        {slot && day && (
          <Panel aria-labelledby="confirm-title">
            <div ref={confirmRef} tabIndex={-1} className={styles.confirm}>
              <h2 id="confirm-title" className={styles.h2}>
                3. Confirm
              </h2>
              <dl className={styles.facts}>
                <div>
                  <dt>Date</dt>
                  <dd>{longDay(day.date)}</dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd>
                    {slot.label} {slotZone(slot)} (Mission time)
                  </dd>
                </div>
                <div>
                  <dt>Where</dt>
                  <dd>
                    {availability.mission.name}, {availability.mission.address}
                  </dd>
                </div>
                {mode === 'reschedule' && app.appointment && (
                  <div>
                    <dt>Replaces</dt>
                    <dd>{app.appointment.label}</dd>
                  </div>
                )}
              </dl>
              <p className={styles.bring}>Bring originals of all uploaded documents and the fee.</p>
              <div className={styles.actions}>
                <Button onClick={() => void confirm()} disabled={busy}>
                  {busy ? 'Please wait…' : mode === 'book' ? 'Confirm booking' : 'Confirm new time'}
                </Button>
                <Button variant="secondary" onClick={() => setSlot(null)}>
                  Choose another time
                </Button>
              </div>
            </div>
          </Panel>
        )}
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Keep my current appointment
          </Button>
        )}
      </div>
    </div>
  );
}

/** One month of the booking calendar as a table; days outside the window are blank. */
function Month({ ym, days, selected, onSelect }: { ym: string; days: AvailabilityDay[]; selected: string | null; onSelect: (d: string) => void }) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const monthName = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <table className={styles.month}>
      <caption>{monthName}</caption>
      <thead>
        <tr>
          {WEEK.map((w) => (
            <th key={w} scope="col">
              {w}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((wk, i) => (
          <tr key={i}>
            {wk.map((n, j) => {
              if (!n) return <td key={j} />;
              const date = `${ym}-${String(n).padStart(2, '0')}`;
              const d = byDate.get(date);
              if (!d) return <td key={j} className={styles.outside} aria-hidden="true">{n}</td>;
              const bookable = d.state === 'available' || d.state === 'limited';
              const label = `${longDay(date)}: ${d.state === 'closed' ? `Closed${d.reason && d.reason !== 'Closed' ? ` (${d.reason})` : ''}` : d.state === 'full' ? 'Full' : d.state === 'past' ? 'Not available' : d.state === 'limited' ? `Few left, ${d.seatsLeft} seats` : `${d.seatsLeft} seats`}`;
              return (
                <td key={j}>
                  {bookable ? (
                    <button
                      type="button"
                      className={`${styles.day} ${styles[d.state]} ${selected === date ? styles.daySelected : ''}`}
                      aria-pressed={selected === date}
                      aria-label={label}
                      onClick={() => onSelect(date)}
                    >
                      <span aria-hidden="true">{n}</span>
                      {d.state === 'limited' && (
                        <span className={styles.few} aria-hidden="true">
                          Few left
                        </span>
                      )}
                    </button>
                  ) : (
                    <span className={`${styles.day} ${styles[d.state === 'past' ? 'closed' : d.state]}`} role="img" aria-label={label}>
                      <span aria-hidden="true">{n}</span>
                      {d.state === 'full' && (
                        <span className={styles.few} aria-hidden="true">
                          Full
                        </span>
                      )}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
