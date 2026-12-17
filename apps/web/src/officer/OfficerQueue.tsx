import { useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { OFFICER_TABS, type OfficerQueue as Data, type OfficerTab } from '@eseva/shared';
import { get } from '../api/client';
import { Panel } from '../layout/Layouts';
import { OfficerPortal } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { FormField, Input, Select } from '../ui/FormField';
import { Table } from '../ui/Table';
import { queueColumns } from './OfficerDashboard';
import styles from './Officer.module.css';

/** Applications queue `/officer/applications` (PRD §8.3). Only applications assigned to this officer [BR-O2-01]. */
export function OfficerQueue() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') && params.get('tab')! in OFFICER_TABS ? params.get('tab') : 'new') as OfficerTab;
  const [q, setQ] = useState(params.get('q') ?? '');
  const query = new URLSearchParams(params);
  query.set('tab', tab);
  const list = useQuery({ queryKey: ['officer', 'queue', query.toString()], queryFn: () => get<Data>(`/officer/applications?${query.toString()}`) });
  const data = list.data;
  const done = useLocation().state as { done?: string; next?: { id: string; applicationNo: string } | null } | null;

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next);
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    setParam('q', q.trim());
  };

  return (
    <OfficerPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/officer/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Applications</span>
      </nav>
      <h1 className={styles.h1}>Applications</h1>
      {done?.done && (
        <div className={styles.doneBanner} role="status">
          <span>{done.done}.</span>
          {done.next && (
            <ButtonLink to={`/officer/applications/${done.next.id}`} size="sm">
              Open next: {done.next.applicationNo}
            </ButtonLink>
          )}
        </div>
      )}

      <nav aria-label="Queue status" className={styles.tabs}>
        {(Object.entries(OFFICER_TABS) as [OfficerTab, (typeof OFFICER_TABS)[OfficerTab]][]).map(([key, t]) => (
          <Link key={key} to={`/officer/applications?tab=${key}`} className={`${styles.tab} ${key === tab ? styles.tabActive : ''}`} aria-current={key === tab ? 'page' : undefined}>
            {t.label} <span className={styles.count}>{data?.counts[key] ?? 0}</span>
          </Link>
        ))}
      </nav>

      <Panel>
        <form role="search" aria-label="Search the queue" className={styles.filters} onSubmit={search} method="post">
          <FormField label="Search" hint="Application no., name or full passport no.">
            <Input value={q} onChange={(e) => setQ(e.target.value)} type="search" />
          </FormField>
          <FormField label="Service">
            <Select value={params.get('serviceId') ?? ''} onChange={(e) => setParam('serviceId', e.target.value)}>
              <option value="">All services</option>
              {(data?.services ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Received from">
            <Input type="date" value={params.get('from') ?? ''} onChange={(e) => setParam('from', e.target.value)} />
          </FormField>
          <FormField label="Received to">
            <Input type="date" value={params.get('to') ?? ''} onChange={(e) => setParam('to', e.target.value)} />
          </FormField>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <p className={styles.resultCount} role="status">
          {list.isLoading ? 'Loading…' : `${data?.total ?? 0} application${data?.total === 1 ? '' : 's'}`}
        </p>
        <Table
          caption={`${OFFICER_TABS[tab].label} applications assigned to you. Resubmitted first, then oldest first.`}
          rowKey={(r) => r.id}
          rows={data?.items ?? []}
          empty={list.isLoading ? 'Loading…' : 'No applications match.'}
          columns={queueColumns(true)}
        />
      </Panel>
    </OfficerPortal>
  );
}

/** Appointments day view `/officer/appointments` (PRD §8.5) – view only in this phase. */
export function OfficerAppointments() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? '';
  const list = useQuery({
    queryKey: ['officer', 'appointments', date],
    queryFn: () =>
      get<{ date: string; timezone: string; items: { id: string; time: string; applicant: string; applicationNo: string; applicationId: string; service: string; status: string }[] }>(
        `/officer/appointments${date ? `?date=${date}` : ''}`,
      ),
  });
  const data = list.data;
  return (
    <OfficerPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/officer/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Appointments</span>
      </nav>
      <h1 className={styles.h1}>Appointments</h1>
      <Panel>
        <div className={styles.dayPicker}>
          <FormField label="Date" hint={data ? `Mission time (${data.timezone})` : undefined}>
            <Input type="date" value={date || data?.date || ''} onChange={(e) => setParams(e.target.value ? { date: e.target.value } : {})} />
          </FormField>
        </div>
        <p className={styles.resultCount} role="status">
          {list.isLoading ? 'Loading…' : `${data?.items.length ?? 0} appointment${data?.items.length === 1 ? '' : 's'}`}
        </p>
        <Table
          caption={`Appointments on ${data?.date ?? ''}`}
          rowKey={(r) => r.id}
          rows={data?.items ?? []}
          empty={list.isLoading ? 'Loading…' : 'No appointments on this day. Appointment booking opens in Phase 6.'}
          columns={[
            { key: 'time', header: 'Time', cell: (r) => r.time },
            { key: 'name', header: 'Applicant', cell: (r) => r.applicant },
            { key: 'no', header: 'Application No.', cell: (r) => <Link to={`/officer/applications/${r.applicationId}`}>{r.applicationNo}</Link> },
            { key: 'service', header: 'Service', cell: (r) => r.service },
            { key: 'status', header: 'Status', cell: (r) => r.status.charAt(0) + r.status.slice(1).toLowerCase() },
          ]}
        />
      </Panel>
    </OfficerPortal>
  );
}
