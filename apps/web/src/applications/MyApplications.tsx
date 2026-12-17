import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { APPLICATION_TABS, type ApplicationList, type ApplicationListItem, type ApplicationTab } from '@eseva/shared';
import { api, get } from '../api/client';
import { Panel } from '../layout/Layouts';
import { ApplicantPortal } from '../portal/Portals';
import { Button, ButtonLink } from '../ui/Button';
import { FormField, Input, Select } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusChip } from '../ui/StatusChip';
import { Table } from '../ui/Table';
import { useToast } from '../ui/Toast';
import styles from './Applications.module.css';

/** Timestamps are shown as dates in the user's own time zone. */
const fmt = (iso: string) => (iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/** My Applications `/applications` (PRD §7.9). */
export function MyApplications() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') && params.get('tab')! in APPLICATION_TABS ? params.get('tab') : 'all') as ApplicationTab;
  const [q, setQ] = useState(params.get('q') ?? '');
  const [deleting, setDeleting] = useState<ApplicationListItem | null>(null);
  const toast = useToast();
  const qc = useQueryClient();

  const query = new URLSearchParams(params);
  query.set('tab', tab);
  const list = useQuery({ queryKey: ['applications', query.toString()], queryFn: () => get<ApplicationList>(`/applications?${query.toString()}`) });

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    next.delete('page');
    setParams(next);
  };

  const search = (e: FormEvent) => {
    e.preventDefault();
    setParam('q', q.trim());
  };

  const removeDraft = async () => {
    if (!deleting) return;
    await api('DELETE', `/applications/${deleting.id}`);
    toast(`Draft ${deleting.applicationNo} deleted`);
    setDeleting(null);
    await qc.invalidateQueries({ queryKey: ['applications'] });
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const data = list.data;
  return (
    <ApplicantPortal>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/dashboard">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">My Applications</span>
      </nav>
      <div className={styles.titleRow}>
        <h1 className={styles.h1}>My Applications</h1>
        <ButtonLink to="/apply" icon={<span aria-hidden="true">+</span>}>
          Apply for a Service
        </ButtonLink>
      </div>

      <nav aria-label="Application status" className={styles.tabs}>
        {(Object.entries(APPLICATION_TABS) as [ApplicationTab, (typeof APPLICATION_TABS)[ApplicationTab]][]).map(([key, t]) => (
          <Link
            key={key}
            to={`/applications?tab=${key}`}
            className={`${styles.tab} ${key === tab ? styles.tabActive : ''}`}
            aria-current={key === tab ? 'page' : undefined}
          >
            {t.label} <span className={styles.count}>{data?.counts[key] ?? 0}</span>
          </Link>
        ))}
      </nav>

      <Panel>
        <form role="search" aria-label="Search applications" className={styles.filters} onSubmit={search}>
          <div className={styles.searchBox}>
            <FormField label="Search" hint="Application number or service">
              <Input value={q} onChange={(e) => setQ(e.target.value)} type="search" />
            </FormField>
          </div>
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
          <FormField label="From">
            <Input type="date" value={params.get('from') ?? ''} onChange={(e) => setParam('from', e.target.value)} />
          </FormField>
          <FormField label="To">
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
          caption={`${APPLICATION_TABS[tab].label} applications. Applications needing your action are listed first.`}
          rowKey={(r) => r.id}
          rows={data?.items ?? []}
          empty={list.isLoading ? 'Loading…' : tab === 'all' && !params.get('q') ? 'You have no applications yet.' : 'No applications match.'}
          columns={[
            { key: 'no', header: 'Application No.', cell: (r) => <Link to={r.status === 'SAVED' ? `/apply/${r.id}` : `/applications/${r.id}`}>{r.applicationNo}</Link> },
            { key: 'service', header: 'Service', cell: (r) => r.service },
            { key: 'mission', header: 'Mission', cell: (r) => r.mission },
            { key: 'sub', header: 'Submitted on', cell: (r) => (r.submittedOn ? fmt(r.submittedOn) : <span aria-label="Not submitted yet">—</span>) },
            { key: 'upd', header: 'Last updated', cell: (r) => fmt(r.updatedOn) },
            { key: 'status', header: 'Status', cell: (r) => <StatusChip status={r.status} /> },
            { key: 'next', header: 'Next action', cell: (r) => <NextAction row={r} onDelete={() => setDeleting(r)} /> },
          ]}
        />
      </Panel>

      <Modal
        open={!!deleting}
        title="Delete this draft?"
        tone="danger"
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Keep draft
            </Button>
            <Button variant="danger" onClick={() => void removeDraft()}>
              Delete draft
            </Button>
          </>
        }
      >
        <p>
          Delete draft <strong>{deleting?.applicationNo}</strong> ({deleting?.service})? Its form and documents are removed. This cannot be undone.
        </p>
      </Modal>
    </ApplicantPortal>
  );
}

function NextAction({ row, onDelete }: { row: ApplicationListItem; onDelete: () => void }) {
  switch (row.nextAction) {
    case 'CONTINUE':
      return (
        <div className={styles.rowActions}>
          <ButtonLink to={`/apply/${row.id}`} size="sm" aria-label={`Continue ${row.applicationNo}`}>
            Continue
          </ButtonLink>
          <Button size="sm" variant="secondary" onClick={onDelete} aria-label={`Delete draft ${row.applicationNo}`}>
            Delete
          </Button>
        </div>
      );
    case 'RESPOND':
      return (
        <ButtonLink to={`/applications/${row.id}/respond`} size="sm" aria-label={`Respond to objection on ${row.applicationNo}`}>
          Respond
        </ButtonLink>
      );
    case 'BOOK':
      return (
        <ButtonLink to={`/applications/${row.id}/book`} size="sm" aria-label={`Book appointment for ${row.applicationNo}`}>
          Book appointment
        </ButtonLink>
      );
    default:
      return (
        <ButtonLink to={`/applications/${row.id}`} size="sm" variant="secondary" aria-label={`View ${row.applicationNo}`}>
          View
        </ButtonLink>
      );
  }
}
