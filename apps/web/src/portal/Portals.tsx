import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Dashboard } from '@eseva/shared';
import { get } from '../api/client';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { PortalLayout, Panel } from '../layout/Layouts';
import type { NavItem } from '../layout/Shell';
import styles from './Portals.module.css';

export const APPLICANT_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'grid', end: true },
  { to: '/profile', label: 'My Profile', icon: 'user' },
  { to: '/apply', label: 'Apply for a Service', icon: 'plusCircle' },
  { to: '/applications', label: 'My Applications', icon: 'file' },
  { to: '/appointments', label: 'Appointments', icon: 'calendar' },
  { to: '/receipts', label: 'Receipts & Downloads', icon: 'download' },
  { to: '/help-faqs', label: 'Help & FAQs', icon: 'help' },
];

export const OFFICER_NAV: NavItem[] = [
  { to: '/officer/dashboard', label: 'Dashboard', icon: 'grid', end: true },
  { to: '/officer/applications', label: 'Applications', icon: 'file' },
  { to: '/officer/appointments', label: 'Appointments', icon: 'calendar' },
  { to: '/officer/help', label: 'Help', icon: 'help' },
];

/** Header right side: avatar, name and role (DESIGN_SPEC §4.5). */
function UserChip() {
  const { me } = useAuth();
  if (!me) return null;
  const initials = me.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const role = me.role === 'OFFICER' ? `${me.designation ?? 'Consular Officer'} · ${me.mission?.city ?? ''}` : 'Applicant';
  return (
    <div className={styles.userChip}>
      <span aria-hidden="true" className={styles.avatar}>
        {initials}
      </span>
      <span>
        <span className={styles.userName}>{me.fullName}</span>
        <span className={styles.userRole}>{role}</span>
      </span>
    </div>
  );
}

export function ApplicantPortal({ children }: { children: ReactNode }) {
  const { logout, me } = useAuth();
  // Same query as the dashboard page, so the badge costs no extra request there
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => get<Dashboard>('/dashboard'), enabled: !!me?.profileComplete || !!me });
  const needs = dash.data?.needsAction ?? 0;
  const nav = APPLICANT_NAV.map((n) => (n.to === '/applications' ? { ...n, badge: { count: needs, srText: 'need action' } } : n));
  return (
    <PortalLayout nav={nav} onLogout={() => void logout()} headerRight={<UserChip />}>
      {children}
    </PortalLayout>
  );
}

export function OfficerPortal({ children }: { children: ReactNode }) {
  const { logout } = useAuth();
  return (
    <PortalLayout nav={OFFICER_NAV} onLogout={() => void logout()} headerRight={<UserChip />}>
      {children}
    </PortalLayout>
  );
}

/** Greeting by the user's local time (PRD §7.7). */
export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Placeholder for screens delivered in later phases (PRD §14). */
export function ComingInPhase({ title, phase, children }: { title: string; phase: number; children?: ReactNode }) {
  return (
    <>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">{title}</span>
      </nav>
      <h1 className={styles.h1}>{title}</h1>
      <Panel>
        <p className={styles.muted}>This screen is delivered in Phase {phase} of the build.</p>
        {children}
      </Panel>
    </>
  );
}

export function ApplicantHome() {
  const { me } = useAuth();
  return (
    <ApplicantPortal>
      <ComingInPhase title={`${greeting()}, ${me?.firstName ?? ''}`} phase={2}>
        <p>You are logged in. The applicant dashboard, matching the approved design, arrives in Phase 2.</p>
        {me?.lastLoginAt && (
          <p className={styles.muted}>
            Last login: {new Date(me.lastLoginAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        )}
      </ComingInPhase>
    </ApplicantPortal>
  );
}

export function ProfileCompletePlaceholder() {
  const { me } = useAuth();
  return (
    <ApplicantPortal>
      <ComingInPhase title="Complete your profile" phase={2}>
        <p>
          Welcome, {me?.firstName}. Before you can apply for a service you will complete your passport, personal and contact details here
          [BR-A2-01].
        </p>
      </ComingInPhase>
    </ApplicantPortal>
  );
}

export function OfficerHome() {
  const { me } = useAuth();
  return (
    <OfficerPortal>
      <ComingInPhase title={`${greeting()}, ${me?.firstName ?? ''}`} phase={4}>
        <p>
          You are logged in as {me?.designation} at {me?.mission?.name}. The officer dashboard and review screens arrive in Phase 4.
        </p>
      </ComingInPhase>
    </OfficerPortal>
  );
}

export function ApplicantPhasePage({ title, phase }: { title: string; phase: number }) {
  return (
    <ApplicantPortal>
      <ComingInPhase title={title} phase={phase} />
    </ApplicantPortal>
  );
}

export function OfficerPhasePage({ title, phase }: { title: string; phase: number }) {
  return (
    <OfficerPortal>
      <ComingInPhase title={title} phase={phase} />
    </OfficerPortal>
  );
}
