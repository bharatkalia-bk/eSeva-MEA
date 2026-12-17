import { useState } from 'react';
import { Link } from 'react-router-dom';
import { APPLICATION_STATUSES, PASSWORD_RULES, type ApplicationStatus } from '@eseva/shared';
import { PortalLayout, Panel } from '../layout/Layouts';
import type { NavItem } from '../layout/Shell';
import { Button, ButtonLink } from '../ui/Button';
import { Checkbox, FormField, Input, Select, Textarea } from '../ui/FormField';
import { Icon } from '../ui/Icon';
import { IconTile } from '../ui/IconTile';
import { Modal } from '../ui/Modal';
import { ActionItem, NoticeItem } from '../ui/Patterns';
import { StatusCard } from '../ui/StatusCard';
import { Badge, StatusChip } from '../ui/StatusChip';
import { JourneyBar, Stepper } from '../ui/Stepper';
import { Table } from '../ui/Table';
import { useToast } from '../ui/Toast';
import styles from './Styleguide.module.css';

/** Applicant sidebar, as in the dashboard design. Shared with the Phase 2 dashboard. */
export const APPLICANT_NAV: NavItem[] = [
  { to: '/styleguide', label: 'Dashboard', icon: 'grid', end: true },
  { to: '/profile', label: 'My Profile', icon: 'user' },
  { to: '/apply', label: 'Apply for a Service', icon: 'plusCircle' },
  { to: '/applications', label: 'My Applications', icon: 'file', badge: { count: 1, srText: 'needs action' } },
  { to: '/appointments', label: 'Appointments', icon: 'calendar' },
  { to: '/receipts', label: 'Receipts & Downloads', icon: 'download' },
  { to: '/help', label: 'Help & FAQs', icon: 'help' },
];

const SWATCHES = [
  ['--blue-key', '#162F6A', 'Key blue: sidebar top, footer, icons'],
  ['--blue-main', '#214AAB', 'Main blue: buttons, links, table header'],
  ['--blue-line', '#BFCDEF', 'Header underline, focus halo'],
  ['--blue-tint-soft', '#E9EEF8', 'Icon tiles, IMPORTANT tag'],
  ['--workspace-bg', '#F9FAFD', 'Area behind panels'],
  ['--linen', '#EBEAEA', 'Borders and dividers'],
  ['--text', '#150202', 'Body text'],
  ['--text-muted', '#606060', 'Secondary text'],
  ['--success', '#198754', 'Success'],
  ['--warning', '#FFC107', 'Warning'],
  ['--error', '#DC3545', 'Error'],
  ['--info', '#0D6EFD', 'Information'],
] as const;

type Row = { no: string; service: string; submitted: string | null; updated: string; status: ApplicationStatus };
const ROWS: Row[] = [
  { no: 'WAS/CRB/2026/000124', service: 'Registration of Birth', submitted: '02 Dec 2026', updated: '08 Dec 2026', status: 'OBJECTION_RAISED' },
  { no: 'WAS/CRD/2026/000098', service: 'Registration of Death', submitted: '28 Nov 2026', updated: '06 Dec 2026', status: 'APPROVED' },
  { no: 'WAS/DRB/2026/000087', service: 'Birth Certificate (Duplicate)', submitted: '01 Dec 2026', updated: '04 Dec 2026', status: 'UNDER_SCRUTINY' },
  { no: 'WAS/CRB/2026/000061', service: 'Registration of Birth', submitted: null, updated: '21 Nov 2026', status: 'SAVED' },
];

export function Styleguide() {
  const toast = useToast();
  const [modal, setModal] = useState(false);
  const [password, setPassword] = useState('Applicant1');
  const [address, setAddress] = useState('2107 Massachusetts Ave NW');

  return (
    <PortalLayout
      nav={APPLICANT_NAV}
      onLogout={() => toast('Logout is wired up in Phase 1.', 'info')}
      headerRight={
        <div className={styles.userChip}>
          <span aria-hidden="true" className={styles.avatar}>
            BK
          </span>
          <span>
            <span className={styles.userName}>Bharat Kalia</span>
            <span className={styles.userRole}>Applicant</span>
          </span>
        </div>
      }
    >
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Styleguide</span>
      </nav>

      <div className={styles.intro}>
        <div>
          <h1 className={styles.h1}>eSeva styleguide</h1>
          <p className={styles.lead}>
            Phase 0 – shared components built from <code>/design/DESIGN_SPEC.md</code>. Compare with{' '}
            <code>/design/eseva-applicant-dashboard.html</code>.
          </p>
        </div>
        <ButtonLink to="/styleguide" icon={<span aria-hidden="true">+</span>}>
          Apply for a Service
        </ButtonLink>
      </div>

      {/* Status cards – exactly the dashboard reference numbers */}
      <section aria-label="Application summary" className={styles.cards}>
        <StatusCard title="Total Applications" count={6} icon="folder" percent={100} subText="Submitted to Missions" to="/styleguide" />
        <StatusCard title="Under Process" count={2} icon="hourglass" percent={33} subText="33% of total" to="/styleguide" />
        <StatusCard title="Approved" count={2} icon="shieldCheck" percent={33} subText="33% of total" to="/styleguide" />
        <StatusCard title="Objected" count={1} icon="warning" percent={17} subText="Needs your action" to="/styleguide" emphasis />
        <StatusCard title="Rejected" count={1} icon="crossCircle" percent={17} subText="17% of total" to="/styleguide" />
      </section>

      <div className={styles.twoCol}>
        <Panel aria-labelledby="sg-ar" className={styles.stack}>
          <div>
            <h2 id="sg-ar" className={styles.h2}>
              Action required
            </h2>
            <p className={styles.muted}>3 items waiting for you</p>
          </div>
          <ActionItem
            iconText="!"
            title="Objection raised – Certificate of Registration of Birth"
            detail="WAS/CRB/2026/000124 · Washington · “Mother's passport copy is not clear”"
            action={
              <ButtonLink to="/styleguide" size="sm" aria-label="Respond to objection on WAS/CRB/2026/000124">
                Respond
              </ButtonLink>
            }
          />
          <ActionItem
            icon="calendar"
            title="Approved – book your appointment"
            detail="WAS/CRD/2026/000098 · Registration of Death · Embassy of India, Washington, Mon–Fri 09:30–12:30"
            action={
              <ButtonLink to="/styleguide" size="sm" aria-label="Book appointment for WAS/CRD/2026/000098">
                Book appointment
              </ButtonLink>
            }
          />
          <ActionItem
            icon="passport"
            title="Passport expires on 10 Mar 2027"
            detail="Many services need at least 6 months of validity. Update your passport details after renewal."
            action={
              <ButtonLink to="/styleguide" size="sm" variant="secondary" aria-label="Update passport details">
                Update
              </ButtonLink>
            }
          />
          <div className={styles.journeyWrap}>
            <JourneyBar
              title="Application journey · WAS/CRB/2026/000124"
              steps={[
                { label: 'Submitted', state: 'done', detail: '02 Dec' },
                { label: 'Assigned', state: 'done', detail: '03 Dec' },
                { label: 'Scrutiny', state: 'done', detail: '05 Dec' },
                { label: 'Objection', state: 'warning', detail: '08 Dec' },
                { label: 'Approved', state: 'pending' },
                { label: 'Appointment', state: 'pending' },
                { label: 'Completed', state: 'pending' },
              ]}
            />
          </div>
        </Panel>

        <section aria-labelledby="sg-mn" className={styles.noticePanel}>
          <div className={styles.noticeHead}>
            <IconTile icon="megaphone" tone="soft" size={36} />
            <div>
              <h2 id="sg-mn" className={styles.h2small}>
                Mission notices
              </h2>
              <div className={styles.mutedSmall}>Embassy of India, Washington</div>
            </div>
          </div>
          <ul className={styles.noticeList}>
            <NoticeItem date="2026-12-12" title="Holiday closure" important body="Consular wing closed on 25 Dec 2026. Appointments resume on 26 Dec." />
            <NoticeItem date="2026-12-02" title="Original documents required" body="Carry originals of all uploaded documents to your appointment." />
            <NoticeItem date="2026-11-24" title="Revised visiting hours" body="Consular counters now open 09:30–12:30, Monday to Friday." />
            <NoticeItem date="2026-11-10" title="Fee payment at counter" body="Service fees are paid at the consulate during your visit, after approval." />
          </ul>
          <Link to="/styleguide" className={styles.viewAll}>
            View all notices
          </Link>
        </section>
      </div>

      <Panel aria-labelledby="sg-ra">
        <div className={styles.panelHead}>
          <h2 id="sg-ra" className={styles.h2}>
            My recent applications
          </h2>
          <Link to="/styleguide" className={styles.strongLink}>
            View all applications
          </Link>
        </div>
        <Table
          caption="Your four most recent applications, with submission and last update dates"
          rowKey={(r) => r.no}
          rows={ROWS}
          columns={[
            { key: 'no', header: 'Application No.', width: '22%', cell: (r) => <Link to="/styleguide">{r.no}</Link> },
            { key: 'service', header: 'Service', width: '27%', cell: (r) => r.service },
            { key: 'sub', header: 'Submitted on', width: '15%', cell: (r) => r.submitted ?? <span aria-label="Not submitted yet">—</span> },
            { key: 'upd', header: 'Last updated', width: '15%', cell: (r) => r.updated },
            { key: 'status', header: 'Status', width: '21%', cell: (r) => <StatusChip status={r.status} /> },
          ]}
        />
      </Panel>

      <h2 className={styles.sectionTitle}>Building blocks</h2>

      <Panel aria-labelledby="sg-colours">
        <h2 id="sg-colours" className={styles.h2}>
          Colours (DBIM Blue group + functional palette)
        </h2>
        <p className={styles.muted}>⚠ Verify the two Blue values against DBIM Figure 1 before release.</p>
        <ul className={styles.swatches}>
          {SWATCHES.map(([token, hex, use]) => (
            <li key={token} className={styles.swatch}>
              <span aria-hidden="true" className={styles.swatchColour} style={{ background: `var(${token})` }} />
              <span>
                <code>{token}</code> {hex}
                <br />
                <span className={styles.mutedSmall}>{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel aria-labelledby="sg-type">
        <h2 id="sg-type" className={styles.h2}>
          Typography – Noto Sans
        </h2>
        <p className={styles.typeH1}>H1 26px / 700 – Good evening, Bharat</p>
        <p className={styles.typeH2}>H2 18px / 700 – Action required</p>
        <p>Body 15px – Apply for miscellaneous consular services at Indian Missions abroad.</p>
        <p className={styles.mutedSmall}>Small 13px – Last login: 15 Dec 2026, 18:40 IST</p>
        <p lang="hi">हिंदी – Noto Sans Devanagari (भारत सरकार)</p>
      </Panel>

      <Panel aria-labelledby="sg-buttons">
        <h2 id="sg-buttons" className={styles.h2}>
          Buttons and chips
        </h2>
        <div className={styles.row}>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="danger">Reject application</Button>
          <Button disabled disabledReason="Waiting for the applicant's response">
            Approve
          </Button>
          <Button size="sm" icon={<Icon name="download" size={16} />}>
            Download receipt
          </Button>
        </div>
        <div className={styles.darkRow}>
          <ButtonLink to="/styleguide" variant="onDark">
            Register as a new user
          </ButtonLink>
          <ButtonLink to="/styleguide" variant="onDarkOutline">
            Login
          </ButtonLink>
        </div>
        <div className={styles.row}>
          {APPLICATION_STATUSES.map((s) => (
            <StatusChip key={s} status={s} />
          ))}
        </div>
        <div className={styles.row}>
          <Badge>IMPORTANT</Badge>
          <Badge tone="line">3</Badge>
        </div>
      </Panel>

      <Panel aria-labelledby="sg-forms">
        <h2 id="sg-forms" className={styles.h2}>
          Form fields
        </h2>
        <div className={styles.formGrid}>
          <FormField label="First name" required hint="As written in your passport">
            <Input defaultValue="Bharat" autoComplete="given-name" />
          </FormField>
          <FormField label="Email" required error="Enter an email address in the format name@example.com">
            <Input type="email" defaultValue="bharat@" autoComplete="email" />
          </FormField>
          <FormField label="Nationality" required>
            <Select defaultValue="INDIA">
              <option value="INDIA">India</option>
              <option value="OTHER">Other</option>
            </Select>
          </FormField>
          <FormField label="Password" required error={PASSWORD_RULES.every((r) => r.test(password)) ? undefined : 'Password does not meet the policy'}>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </FormField>
          <div className={styles.checklist} aria-live="polite">
            <span className={styles.mutedSmall}>Password must have:</span>
            <ul>
              {PASSWORD_RULES.map((r) => {
                const ok = r.test(password);
                return (
                  <li key={r.id} className={ok ? styles.ok : styles.notOk}>
                    <span aria-hidden="true">{ok ? '✓' : '✗'}</span> {r.label}
                    <span className="sr-only">{ok ? ' – done' : ' – missing'}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <FormField label="Present address" required count={{ value: address.length, max: 100 }}>
            <Textarea maxLength={100} value={address} onChange={(e) => setAddress(e.target.value)} />
          </FormField>
        </div>
        <Checkbox label={<>I agree to the <Link to="/terms-of-use">Terms of Use</Link> and <Link to="/privacy-policy">Privacy Policy</Link></>} />
      </Panel>

      <Panel aria-labelledby="sg-stepper">
        <h2 id="sg-stepper" className={styles.h2}>
          Wizard stepper
        </h2>
        <Stepper
          label="Application steps"
          steps={[
            { label: 'Mission & service', state: 'done' },
            { label: 'Application form', state: 'done' },
            { label: 'Documents', state: 'current' },
            { label: 'Review & declaration', state: 'pending' },
            { label: 'Submitted', state: 'pending' },
          ]}
        />
      </Panel>

      <Panel aria-labelledby="sg-feedback">
        <h2 id="sg-feedback" className={styles.h2}>
          Dialogs and messages
        </h2>
        <div className={styles.row}>
          <Button variant="secondary" onClick={() => setModal(true)}>
            Open confirmation dialog
          </Button>
          <Button variant="secondary" onClick={() => toast('Draft saved')}>
            Show success message
          </Button>
          <Button variant="secondary" onClick={() => toast('Sorry, this slot was just booked. Please choose another.', 'error')}>
            Show error message
          </Button>
        </div>
      </Panel>

      <Modal
        open={modal}
        title="Submit WAS/CRB/2026/000125?"
        onClose={() => setModal(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setModal(false);
                toast('Application submitted');
              }}
            >
              Submit
            </Button>
          </>
        }
      >
        <p>
          Submit WAS/CRB/2026/000125 to Embassy of India, Washington? You cannot edit it after submitting unless the Mission raises an
          objection.
        </p>
      </Modal>
    </PortalLayout>
  );
}
