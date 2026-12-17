import { Injectable } from '@nestjs/common';
import {
  allFields,
  maskPassport,
  OFFICER_TABS,
  STATUS_LABEL,
  type ApplicationStatus,
  type FormData,
  type FormSchema,
  type OfficerApplicationDetail,
  type OfficerDashboard,
  type OfficerHistoryEntry,
  type OfficerQueue,
  type OfficerQueueItem,
  type OfficerTab,
} from '@eseva/shared';
import { config } from '../config.js';
import { AuditService } from '../common/audit.service.js';
import { badRequest, forbidden, notFound, type ClientInfo } from '../common/http.js';
import { WorkflowService } from '../applications/workflow.service.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma.service.js';
import { ReceiptService } from '../receipts/receipt.service.js';

const DAY = 86_400_000;
const toDmy = (d: Date | null | undefined) => (d ? `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}` : '');
const daysSince = (d: Date | null) => (d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / DAY)) : 0);
const PENDING: ApplicationStatus[] = ['ASSIGNED', 'UNDER_SCRUTINY', 'RESUBMITTED'];

/** Mission Officer portal (PRD §8). Officers only ever see applications assigned to them [BR-O2-01]. */
@Injectable()
export class OfficerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflow: WorkflowService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly receipts: ReceiptService,
  ) {}

  private async officer(userId: string) {
    const o = await this.prisma.officerProfile.findUnique({ where: { userId }, include: { mission: true, user: true } });
    if (!o || !o.active) throw forbidden('Your officer account is not active.');
    return o;
  }

  /** Received = last time it reached the officer (resubmitted time for resubmissions). */
  private received(history: { toStatus: ApplicationStatus; at: Date }[]) {
    const r = [...history].reverse().find((h) => h.toStatus === 'RESUBMITTED' || h.toStatus === 'SUBMITTED');
    return r?.at ?? null;
  }

  private queueItem(a: {
    id: string;
    applicationNo: string;
    status: ApplicationStatus;
    service: { name: string };
    applicant: { applicantProfile: { firstName: string; surname: string | null; passportNo: string } | null };
    statusHistory: { toStatus: ApplicationStatus; at: Date }[];
  }): OfficerQueueItem {
    const received = this.received(a.statusHistory);
    const last = a.statusHistory[a.statusHistory.length - 1];
    return {
      id: a.id,
      applicationNo: a.applicationNo,
      applicant: [a.applicant.applicantProfile?.firstName, a.applicant.applicantProfile?.surname].filter(Boolean).join(' '),
      passportMasked: maskPassport(a.applicant.applicantProfile?.passportNo ?? ''),
      service: a.service.name,
      receivedOn: received?.toISOString() ?? null,
      lastAction: last ? `${STATUS_LABEL[last.toStatus]} · ${last.at.toISOString().slice(0, 10)}` : '',
      daysWaiting: PENDING.includes(a.status) ? daysSince(received) : 0,
      status: a.status,
    };
  }

  private async assigned(userId: string) {
    return this.prisma.application.findMany({
      where: { assignedOfficerId: userId, deletedAt: null },
      include: { service: true, applicant: { include: { applicantProfile: true } }, statusHistory: { orderBy: { at: 'asc' } } },
    });
  }

  /** Resubmitted first, then oldest first [BR-O2-03]. */
  private sortQueue(items: OfficerQueueItem[]) {
    const rank = (s: ApplicationStatus) => (s === 'RESUBMITTED' ? 0 : PENDING.includes(s) ? 1 : 2);
    return items.sort((a, b) => rank(a.status) - rank(b.status) || (a.receivedOn ?? '').localeCompare(b.receivedOn ?? ''));
  }

  // ───────────────────────── Dashboard & queue ─────────────────────────

  async dashboard(userId: string): Promise<OfficerDashboard> {
    const o = await this.officer(userId);
    const apps = await this.assigned(userId);
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const decidedThisMonth = (s: ApplicationStatus) => apps.filter((a) => a.status === s && a.decidedAt && a.decidedAt >= monthStart).length;
    const items = this.sortQueue(apps.map((a) => this.queueItem(a)));
    const pending = items.filter((i) => PENDING.includes(i.status));
    const bucket = (lo: number, hi: number) => pending.filter((i) => i.daysWaiting >= lo && i.daysWaiting <= hi).length;

    // Today's appointments in Mission local time (view only in this phase)
    const tz = o.mission.timezone;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    const appts = await this.prisma.appointment.findMany({
      where: { missionId: o.missionId, status: 'BOOKED', slotStart: { gte: new Date(Date.now() - 2 * DAY), lte: new Date(Date.now() + 2 * DAY) } },
      include: { application: { include: { applicant: { include: { applicantProfile: true } } } } },
      orderBy: { slotStart: 'asc' },
    });

    return {
      mission: { id: o.mission.id, name: o.mission.name, city: o.mission.city, timezone: tz },
      cards: {
        new: apps.filter((a) => a.status === 'ASSIGNED').length,
        resubmitted: apps.filter((a) => a.status === 'RESUBMITTED').length,
        scrutiny: apps.filter((a) => a.status === 'UNDER_SCRUTINY').length,
        withApplicant: apps.filter((a) => a.status === 'OBJECTION_RAISED').length,
        approvedThisMonth: decidedThisMonth('APPROVED') + apps.filter((a) => a.status === 'APPOINTMENT_BOOKED' && a.decidedAt && a.decidedAt >= monthStart).length,
        rejectedThisMonth: decidedThisMonth('REJECTED'),
      },
      queue: pending.slice(0, 8),
      ageBuckets: [
        { label: '0–7 days', count: bucket(0, 7) },
        { label: '8–15 days', count: bucket(8, 15) },
        { label: '16–30 days', count: bucket(16, 30) },
        { label: 'Over 30 days', count: bucket(31, Infinity) },
      ],
      todaysAppointments: appts
        .filter((a) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(a.slotStart) === today)
        .map((a) => ({
          time: a.slotStart.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }),
          applicant: [a.application.applicant.applicantProfile?.firstName, a.application.applicant.applicantProfile?.surname].filter(Boolean).join(' '),
          applicationNo: a.application.applicationNo,
          applicationId: a.applicationId,
        })),
    };
  }

  async queue(userId: string, q: { tab?: string; q?: string; serviceId?: string; from?: string; to?: string }): Promise<OfficerQueue> {
    await this.officer(userId);
    const tab = (q.tab && q.tab in OFFICER_TABS ? q.tab : 'new') as OfficerTab;
    const apps = await this.assigned(userId);
    const all = apps.map((a) => ({ a, item: this.queueItem(a) }));
    const counts = Object.fromEntries(
      Object.entries(OFFICER_TABS).map(([k, t]) => [k, t.statuses ? all.filter(({ a }) => (t.statuses as readonly string[]).includes(a.status)).length : all.length]),
    ) as Record<OfficerTab, number>;
    const statuses = OFFICER_TABS[tab].statuses as readonly string[] | null;
    const s = q.q?.trim().toLowerCase();
    const from = q.from ? new Date(`${q.from}T00:00:00Z`) : null;
    const to = q.to ? new Date(`${q.to}T23:59:59Z`) : null;
    const items = all
      .filter(({ a }) => !statuses || statuses.includes(a.status))
      .filter(({ a, item }) => !s || item.applicationNo.toLowerCase().includes(s) || item.applicant.toLowerCase().includes(s) || (a.applicant.applicantProfile?.passportNo ?? '').toLowerCase() === s)
      .filter(({ a }) => !q.serviceId || a.serviceId === q.serviceId)
      .filter(({ item }) => !from || (item.receivedOn && new Date(item.receivedOn) >= from))
      .filter(({ item }) => !to || (item.receivedOn && new Date(item.receivedOn) <= to))
      .map(({ item }) => item);
    return {
      items: this.sortQueue(items),
      counts,
      total: items.length,
      services: [...new Map(apps.map((a) => [a.serviceId, { id: a.serviceId, name: a.service.name }])).values()],
    };
  }

  // ───────────────────────── Review ─────────────────────────

  private async load(userId: string, id: string) {
    const app = await this.prisma.application
      .findFirst({
        where: { id, deletedAt: null },
        include: {
          service: true,
          mission: true,
          applicant: { include: { applicantProfile: true } },
          missionService: { include: { formSchema: true, documentRequirements: { orderBy: { sortOrder: 'asc' } } } },
          // Only versions sent to the Mission – a response being prepared stays private until resubmit
          versions: { where: { submittedAt: { not: null } }, orderBy: { versionNo: 'desc' }, take: 2 },
          documents: { include: { file: true } },
          statusHistory: { orderBy: { at: 'asc' }, include: { actor: { include: { officerProfile: true, applicantProfile: true } } } },
          notes: { orderBy: { at: 'asc' } },
        },
      })
      .catch(() => null);
    // Same answer for "not yours" and "does not exist" [BR-O2-01]
    if (!app || app.assignedOfficerId !== userId) throw notFound('Application not found in your queue.');
    return app;
  }

  /** Opening an Assigned or Resubmitted application sets Under scrutiny automatically [BR-O3-01]. */
  async open(userId: string, id: string, client: ClientInfo): Promise<OfficerApplicationDetail> {
    const app = await this.load(userId, id);
    if (app.status === 'ASSIGNED' || app.status === 'RESUBMITTED') {
      await this.prisma.$transaction((tx) => this.workflow.transition(tx, id, 'OPEN', { userId, role: 'OFFICER' }, { client }));
      await this.audit.record({ action: 'OPENED_FOR_SCRUTINY', entity: 'Application', entityId: id, userId, role: 'OFFICER', missionId: app.missionId, client });
      return this.detail(userId, id);
    }
    return this.detail(userId, id);
  }

  async detail(userId: string, id: string): Promise<OfficerApplicationDetail> {
    const app = await this.load(userId, id);
    const p = app.applicant.applicantProfile;
    const addr = (o: unknown, keys: string[]) =>
      keys
        .map((k) => (o as Record<string, string> | null)?.[k])
        .filter(Boolean)
        .join(', ');
    const current = app.versions[0];
    const previous = app.versions[1] ?? null;
    const currentDocs = app.documents.filter((d) => d.replacedInVersion === null && d.versionNo <= app.currentVersion);
    const blocked: Record<string, string | null> = {
      OBJECTION_RAISED: 'Waiting for the applicant’s response',
      APPROVED: 'Already approved',
      APPOINTMENT_BOOKED: 'Already approved',
      REJECTED: 'Already rejected',
      SAVED: 'Not submitted',
      SUBMITTED: 'Not assigned yet',
    };
    const reason = blocked[app.status] ?? (app.status === 'UNDER_SCRUTINY' ? null : 'Open the application first');

    const history: OfficerHistoryEntry[] = [
      ...app.statusHistory.map((h) => ({
        at: h.at.toISOString(),
        kind: 'status' as const,
        label: STATUS_LABEL[h.toStatus],
        by:
          h.actorRole === 'SYSTEM'
            ? 'eSeva'
            : h.actor?.officerProfile
              ? h.actor.officerProfile.fullName
              : h.actor?.applicantProfile
                ? `${h.actor.applicantProfile.firstName} (applicant)`
                : h.actorRole,
        publicRemarks: h.publicRemarks,
        internalRemarks: h.internalRemarks,
      })),
      ...app.notes.map((n) => ({ at: n.at.toISOString(), kind: 'note' as const, label: 'Internal note', by: 'Mission', publicRemarks: null, internalRemarks: n.text })),
    ].sort((a, b) => a.at.localeCompare(b.at));

    // Suggest the next application to work on (resubmitted first, then oldest)
    const next = (await this.queue(userId, { tab: 'all' })).items.find((i) => i.id !== id && PENDING.includes(i.status));

    return {
      id: app.id,
      applicationNo: app.applicationNo,
      status: app.status,
      service: { code: app.service.code, name: app.service.name },
      mission: { name: app.mission.name, timezone: app.mission.timezone },
      receivedAt: this.received(app.statusHistory)?.toISOString() ?? null,
      currentVersion: app.currentVersion,
      applicant: {
        name: [p?.firstName, p?.surname].filter(Boolean).join(' '),
        passportNo: p?.passportNo ?? '',
        dob: toDmy(p?.dob),
        email: app.applicant.email,
        mobile: p ? `${p.mobile}` : '',
        nationality: p?.nationality ?? '',
        gender: p?.gender ?? null,
        placeOfBirth: p?.placeOfBirth ? `${p.placeOfBirth}, ${p.countryOfBirth ?? ''}` : null,
        occupation: p?.occupation ?? null,
        fatherName: p?.fatherName ?? null,
        motherName: p?.motherName ?? null,
        currentAddress: addr(p?.currentAddress, ['line1', 'line2', 'city', 'state', 'postalCode', 'country']),
        permanentAddressIndia: addr(p?.permanentAddressIndia, ['line1', 'line2', 'city', 'district', 'state', 'pin']),
      },
      formSchema: (app.missionService.formSchema?.schema as FormSchema) ?? { sections: [] },
      formData: (current?.formData ?? {}) as FormData,
      previousFormData: previous && app.currentVersion > 1 ? ((previous.formData ?? {}) as FormData) : null,
      requirements: app.missionService.documentRequirements.map((r) => ({ id: r.id, code: r.code, name: r.name, instruction: r.instruction, mandatory: r.mandatory, maxSizeMb: r.maxSizeMb, allowedTypes: r.allowedTypes })),
      documents: currentDocs.map((d) => {
        const earlier = app.documents.some((x) => x.requirementId === d.requirementId && x.replacedInVersion === app.currentVersion);
        return {
          id: d.id,
          requirementId: d.requirementId,
          fileId: d.fileId,
          originalName: d.file.originalName,
          sizeBytes: d.file.sizeBytes,
          pages: d.file.pages,
          uploadedAt: d.createdAt.toISOString(),
          versionNo: d.versionNo,
          change: app.currentVersion === 1 ? 'new' : earlier && d.versionNo === app.currentVersion ? 'replaced' : d.versionNo === app.currentVersion ? 'new' : 'unchanged',
        };
      }),
      history,
      actions: { approve: reason, reject: reason, objection: reason },
      nextInQueue: next ? { id: next.id, applicationNo: next.applicationNo } : null,
    };
  }

  // ───────────────────────── Decisions ─────────────────────────

  private vars(app: Awaited<ReturnType<OfficerService['load']>>) {
    return { applicationNo: app.applicationNo, service: app.service.name, mission: app.mission.name };
  }

  /** Raise objection (PRD §8.4): public remarks to the applicant, optional flags and internal remarks [BR-O3-02]. */
  async objection(userId: string, id: string, b: { remarks: string; flaggedFields: string[]; flaggedDocuments: string[]; internalRemarks?: string }, client: ClientInfo) {
    const o = await this.officer(userId);
    const app = await this.load(userId, id);
    const fieldIds = new Set(allFields((app.missionService.formSchema?.schema as FormSchema) ?? { sections: [] }).map((f) => f.id));
    const docCodes = new Set(app.missionService.documentRequirements.map((r) => r.code));
    const badField = b.flaggedFields.find((f) => !fieldIds.has(f));
    const badDoc = b.flaggedDocuments.find((d) => !docCodes.has(d));
    if (badField || badDoc) throw badRequest('Some flagged items do not belong to this application.');

    await this.prisma.$transaction(async (tx) => {
      await this.workflow.transition(tx, id, 'RAISE_OBJECTION', { userId, role: 'OFFICER' }, { client, publicRemarks: b.remarks, internalRemarks: b.internalRemarks || null });
      const round = (await tx.objection.count({ where: { applicationId: id } })) + 1;
      await tx.objection.create({
        data: { applicationId: id, round, officerId: userId, remarks: b.remarks, internalRemarks: b.internalRemarks || null, flaggedFields: b.flaggedFields, flaggedDocuments: b.flaggedDocuments },
      });
    });
    await this.audit.record({ action: 'OBJECTION_RAISED', entity: 'Application', entityId: id, userId, role: 'OFFICER', missionId: app.missionId, newValue: { flaggedFields: b.flaggedFields, flaggedDocuments: b.flaggedDocuments }, client });
    // Applicant gets the public remarks only – never the internal ones [BR-C1-03, BR-A10-03]
    const name = app.applicant.applicantProfile?.firstName ?? '';
    await this.mail.send('OBJECTION_APPLICANT', app.applicant.email, { ...this.vars(app), name, remarks: b.remarks, link: `${config.appBaseUrl}/applications/${id}/respond` }, { applicationId: id });
    await this.mail.send('OBJECTION_OFFICER', o.user.email, { ...this.vars(app), name: o.fullName.split(' ')[0], remarks: b.remarks }, { applicationId: id });
    return { status: 'OBJECTION_RAISED' as const };
  }

  /** Approve: decision, acknowledgement receipt with QR, emails with the PDF [BR-A8-01]. */
  async approve(userId: string, id: string, b: { remarks?: string; internalRemarks?: string }, client: ClientInfo) {
    const o = await this.officer(userId);
    const app = await this.load(userId, id);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.workflow.transition(tx, id, 'APPROVE', { userId, role: 'OFFICER' }, { client, publicRemarks: b.remarks || null, internalRemarks: b.internalRemarks || null, data: { decidedAt: now } });
      await tx.decision.create({ data: { applicationId: id, type: 'APPROVED', remarks: b.remarks || null, internalRemarks: b.internalRemarks || null, officerId: userId } });
    });
    const p = app.applicant.applicantProfile;
    const { pdf, receipt } = await this.receipts.issue(id, 'ACKNOWLEDGEMENT', (qrToken) => ({
      title: 'Acknowledgement Receipt',
      applicationNo: app.applicationNo,
      applicantName: [p?.firstName, p?.surname].filter(Boolean).join(' '),
      passportNo: p?.passportNo ?? '',
      service: app.service.name,
      mission: app.mission.name,
      rows: [
        ['Approval date', now.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: app.mission.timezone })],
        ['Approving authority', `${o.designation}, ${app.mission.name}`],
        ['Fee payable at the Mission', `${app.feeCurrency ?? ''} ${app.feeAmountAtSubmission ?? ''}`.trim()],
      ],
      notes: ['Book an appointment on eSeva and bring the original documents and the fee to the Mission.'],
      qrToken,
    }));
    await this.audit.record({ action: 'APPROVED', entity: 'Application', entityId: id, userId, role: 'OFFICER', missionId: app.missionId, newValue: { receipt: receipt.id }, client });
    const attachment = { filename: `Acknowledgement-${app.applicationNo.replace(/\//g, '-')}.pdf`, content: pdf, contentType: 'application/pdf' };
    await this.mail.send('APPROVED_APPLICANT', app.applicant.email, { ...this.vars(app), name: p?.firstName ?? '', link: `${config.appBaseUrl}/applications/${id}/book` }, { applicationId: id, attachments: [attachment] });
    await this.mail.send('APPROVED_OFFICER', o.user.email, { ...this.vars(app), name: o.fullName.split(' ')[0] }, { applicationId: id });
    return { status: 'APPROVED' as const, receiptId: receipt.id };
  }

  /** Reject: reason + remarks; final [BR-O3-05]. */
  async reject(userId: string, id: string, b: { reasonCode: string; remarks: string; internalRemarks?: string }, client: ClientInfo) {
    const o = await this.officer(userId);
    const app = await this.load(userId, id);
    const reason = await this.prisma.rejectionReason.findFirst({ where: { code: b.reasonCode, active: true } });
    if (!reason) throw badRequest('Choose a rejection reason.', { reasonCode: 'Choose a rejection reason.' });
    const publicText = `${reason.text}: ${b.remarks}`;
    await this.prisma.$transaction(async (tx) => {
      await this.workflow.transition(tx, id, 'REJECT', { userId, role: 'OFFICER' }, { client, publicRemarks: publicText, internalRemarks: b.internalRemarks || null, data: { decidedAt: new Date() } });
      await tx.decision.create({ data: { applicationId: id, type: 'REJECTED', reasonCode: reason.code, remarks: b.remarks, internalRemarks: b.internalRemarks || null, officerId: userId } });
    });
    await this.audit.record({ action: 'REJECTED', entity: 'Application', entityId: id, userId, role: 'OFFICER', missionId: app.missionId, newValue: { reason: reason.code }, client });
    await this.mail.send('REJECTED_APPLICANT', app.applicant.email, { ...this.vars(app), name: app.applicant.applicantProfile?.firstName ?? '', remarks: publicText }, { applicationId: id });
    await this.mail.send('REJECTED_OFFICER', o.user.email, { ...this.vars(app), name: o.fullName.split(' ')[0] }, { applicationId: id });
    return { status: 'REJECTED' as const };
  }

  async note(userId: string, id: string, text: string, client: ClientInfo) {
    const app = await this.load(userId, id);
    await this.prisma.internalNote.create({ data: { applicationId: id, officerId: userId, text } });
    await this.audit.record({ action: 'INTERNAL_NOTE', entity: 'Application', entityId: id, userId, role: 'OFFICER', missionId: app.missionId, client });
    return { ok: true };
  }

  async appointments(userId: string, date?: string) {
    const o = await this.officer(userId);
    const tz = o.mission.timezone;
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    const around = new Date(`${day}T12:00:00Z`);
    const rows = await this.prisma.appointment.findMany({
      where: { missionId: o.missionId, slotStart: { gte: new Date(around.getTime() - 1.5 * DAY), lte: new Date(around.getTime() + 1.5 * DAY) } },
      include: { application: { include: { service: true, applicant: { include: { applicantProfile: true } } } } },
      orderBy: { slotStart: 'asc' },
    });
    return {
      date: day,
      timezone: tz,
      items: rows
        .filter((a) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(a.slotStart) === day)
        .map((a) => ({
          id: a.id,
          time: `${a.slotStart.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz })}–${a.slotEnd.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz })}`,
          applicant: [a.application.applicant.applicantProfile?.firstName, a.application.applicant.applicantProfile?.surname].filter(Boolean).join(' '),
          applicationNo: a.application.applicationNo,
          applicationId: a.applicationId,
          service: a.application.service.name,
          status: a.status,
        })),
    };
  }

  standardRemarks() {
    return this.prisma.standardRemark.findMany({ where: { active: true }, orderBy: { text: 'asc' }, select: { id: true, category: true, text: true } });
  }

  rejectionReasons() {
    return this.prisma.rejectionReason.findMany({ where: { active: true }, orderBy: { text: 'asc' }, select: { code: true, text: true } });
  }
}
