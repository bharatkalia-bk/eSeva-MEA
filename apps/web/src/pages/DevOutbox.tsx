import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError, get } from '../api/client';
import { PublicLayout } from '../layout/Layouts';
import { Button } from '../ui/Button';
import { FormField, Input } from '../ui/FormField';
import styles from './StaticPage.module.css';

type Mail = { id: string; to: string; event: string; subject: string; body: string; status: string; at: string };

/** Test outbox: shows emails when no SMTP server is configured (replaces Mailpit on Vercel). */
export function DevOutbox() {
  const [to, setTo] = useState('');
  const [filter, setFilter] = useState('');
  const q = useQuery({
    queryKey: ['outbox', filter],
    queryFn: () => get<Mail[]>(`/dev/outbox${filter ? `?to=${encodeURIComponent(filter)}` : ''}`),
    refetchInterval: 5000,
    retry: false,
  });
  return (
    <PublicLayout>
      <div className={styles.wrap}>
        <h1 className={styles.h1}>Test outbox</h1>
        <p>Emails the system would send. For testing only – this page is switched off on the live site.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilter(to.trim());
          }}
          style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 18 }}
        >
          <div style={{ flex: '1 1 260px' }}>
            <FormField label="Recipient email (optional)">
              <Input value={to} onChange={(e) => setTo(e.target.value)} type="email" />
            </FormField>
          </div>
          <Button type="submit" variant="secondary">
            Show
          </Button>
        </form>
        {q.error instanceof ApiError && q.error.status === 404 && <p>The test outbox is switched off.</p>}
        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(q.data ?? []).map((m) => (
            <li key={m.id} style={{ border: '1px solid var(--linen)', borderRadius: 10, padding: 14 }}>
              <div style={{ fontWeight: 700 }}>{m.subject}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                To {m.to} · {new Date(m.at).toLocaleString('en-GB')} · {m.event}
              </div>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: '8px 0 0' }}>{m.body}</pre>
            </li>
          ))}
        </ul>
      </div>
    </PublicLayout>
  );
}
