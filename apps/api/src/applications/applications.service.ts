import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import {
  APPLICATION_TABS,
  cleanFormData,
  DRAFT_REMINDER_DAYS_BEFORE,
  DRAFT_RETENTION_DAYS,
  nextActionFor,
  STATUS_LABEL,
  validateForm,
  type ApplicationDetail,
  type ApplicationList,
  type ApplicationStatus,
  type ApplicationTab,
  type FormData,
  type FormSchema,
  type TimelineEntry,
} from '@eseva/shared';
import { config } from '../config.js';
import { AuditService } from '../common/audit.service.js';
import { AppError, badRequest, conflict, forbidden, notFound, type ClientInfo } from '../common/http.js';
import { checkUpload, FileRejected } from '../files/file-check.js';
import { StorageService } from '../files/storage.service.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma.service.js';
import { WorkflowService } from './workflow.service.js';

const toDmy = (d: Date | null | undefined) => (d ? `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}` : '');
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const PENDING_FOR_OFFICER: ApplicationStatus[] = ['ASSIGNED', 'UNDER_SCRUTINY', 'RESUBMITTED'];
const OPEN: ApplicationStatus[] = ['SAVED', 'SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'OBJECTION_RAISED', 'RESUBMITTED', 'APPROVED', 'APPOINTMENT_BOOKED'];

/** Applicant side of applications (PRD §7.8–7.10, §9.4). */
@Injectable()
export class ApplicationsService {
  private readonly log = new Logger('Applications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly workflow: WorkflowService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  // ───────────────────────── Loading & access ─────────────────────────

  /** Loads an application the applicant owns, or 404 (never reveals other people's applications). */
  private async owned(userId: string, id: string) {
    const app = await this.prisma.application
      .findFirst({
        where: { id, applicantId: userId, deletedAt: null },
        include: {
          service: true,
          mission: true,
          missionService: { include: { formSchema: true, documentRequirements: { orderBy: { sortOrder: 'asc' } } } },
          versions: { orderBy: { versionNo: 'desc' }, take: 1 },
          documents: { where: { replacedInVersion: null }, include: { file: true } },
          statusHistory: { orderBy: { at: 'asc' } },
          objections: { orderBy: { round: 'desc' }, take: 1 },
        },
      })
      .catch(() => null);
    if (!app) throw notFound('Application not found.');
    return app;
  }

  private schemaOf(app: { missionService: { formSchema: { schema: unknown } | null } }): FormSchema {
    return (app.missionService.formSchema?.schema as FormSchema) ?? { sections: [] };
  }

  /** Profile checks before applying [BR-A2-01, BR-A2-03]. */
  private async assertCanApply(userId: string) {
    const p = await this.prisma.applicantProfile.findUnique({ where: { userId } });
    if (!p?.completedAt) throw forbidden('Complete your profile before applying.', { code: 'PROFILE_INCOMPLETE' });
    if (p.passportExpiryDate && p.passportExpiryDate < new Date()) {
      throw forbidden('Your passport has expired. Update your passport details before applying.', { code: 'PASSPORT_EXPIRED' });
    }
    return p;
  }

  // ───────────────────────── Drafts ─────────────────────────

  /** Open (non-final) application for the same Mission + service, if any [BR-A4-06]. */
  async openCheck(userId: string, missionServiceId: string) {
    const ms = await this.prisma.missionService.findUnique({ where: { id: missionServiceId } });
    if (!ms) throw notFound('This service is not available at this Mission.');
    const open = await this.prisma.application.findFirst({
      where: { applicantId: userId, missionId: ms.missionId, serviceId: ms.serviceId, deletedAt: null, status: { in: OPEN } },
      orderBy: { updatedAt: 'desc' },
    });
    return { open: open ? { id: open.id, applicationNo: open.applicationNo, status: open.status, statusLabel: STATUS_LABEL[open.status] } : null };
  }

  /** Creates a SAVED draft with its application number when step 2 is first saved [BR-A4-07]. */
  async createDraft(userId: string, missionServiceId: string, formData: Record<string, unknown>, client: ClientInfo) {
    await this.assertCanApply(userId);
    const ms = await this.prisma.missionService.findFirst({
      where: { id: missionServiceId, active: true, service: { active: true }, mission: { active: true } },
      include: { formSchema: true, mission: true, service: true },
    });
    if (!ms) throw notFound('This service is not available at this Mission.');
    const schema = (ms.formSchema?.schema as FormSchema) ?? { sections: [] };
    const data = cleanFormData(schema, formData);
    const errors = validateForm(schema, data, { partial: true });
    if (Object.keys(errors).length) throw badRequest('Please correct the errors in the form.', errors);

    const app = await this.prisma.$transaction(async (tx) => {
      const applicationNo = await this.workflow.nextApplicationNo(tx, ms.mission.code, ms.service.code);
      return tx.application.create({
        data: {
          applicationNo,
          applicantId: userId,
          missionId: ms.missionId,
          serviceId: ms.serviceId,
          missionServiceId: ms.id,
          status: 'SAVED',
          versions: { create: { versionNo: 1, formData: data } },
        },
      });
    });
    await this.audit.record({ action: 'DRAFT_CREATED', entity: 'Application', entityId: app.id, userId, role: 'APPLICANT', missionId: ms.missionId, client });
    return { id: app.id, applicationNo: app.applicationNo };
  }

  /** Saves the form of a draft (partial validation – mandatory fields are enforced on continue/submit). */
  async saveForm(userId: string, id: string, formData: Record<string, unknown>, opts: { complete?: boolean }) {
    const app = await this.owned(userId, id);
    if (app.status !== 'SAVED') throw conflict('This application has been submitted and can no longer be edited.', { code: 'NOT_EDITABLE' });
    const schema = this.schemaOf(app);
    const data = cleanFormData(schema, formData);
    const errors = validateForm(schema, data, { partial: !opts.complete });
    if (Object.keys(errors).length) throw badRequest('Please correct the errors in the form.', errors);
    await this.prisma.applicationVersion.update({ where: { id: app.versions[0].id }, data: { formData: data } });
    await this.prisma.application.update({ where: { id }, data: { updatedAt: new Date() } });
    return { saved: true, savedAt: new Date().toISOString() };
  }

  async deleteDraft(userId: string, id: string, client: ClientInfo) {
    const app = await this.owned(userId, id);
    if (app.status !== 'SAVED') throw conflict('Submitted applications cannot be deleted.', { code: 'NOT_DRAFT' });
    await this.prisma.application.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.record({ action: 'DRAFT_DELETED', entity: 'Application', entityId: id, userId, role: 'APPLICANT', client });
    return { deleted: true };
  }

  // ───────────────────────── Documents ─────────────────────────

  async uploadDocument(userId: string, id: string, requirementId: string, file: { buffer: Buffer; originalname: string } | undefined, client: ClientInfo) {
    const app = await this.owned(userId, id);
    if (app.status !== 'SAVED') throw conflict('This application has been submitted and can no longer be edited.', { code: 'NOT_EDITABLE' });
    const req = app.missionService.documentRequirements.find((r) => r.id === requirementId);
    if (!req) throw badRequest('This document slot does not belong to this application.');
    if (!file?.buffer?.length) throw badRequest('Choose a file to upload.', { file: 'Choose a file to upload.' });

    let checked;
    try {
      checked = await checkUpload(file.buffer, { maxSizeMb: req.maxSizeMb, allowedTypes: req.allowedTypes });
    } catch (e) {
      if (e instanceof FileRejected) throw badRequest(e.message, { file: e.message });
      throw e;
    }
    const storedName = randomUUID().replace(/-/g, '');
    await this.storage.put(storedName, checked.pdf);
    // Malware scan hook [BR-A4-04]: no scanner can run on Vercel – recorded as SKIPPED (DECISIONS.md D5)
    const stored = await this.prisma.storedFile.create({
      data: {
        ownerUserId: userId,
        originalName: safeName(file.originalname, checked.convertedFrom),
        storedName,
        mimeType: checked.mimeType,
        sizeBytes: checked.pdf.length,
        sha256: createHash('sha256').update(checked.pdf).digest('hex'),
        pages: checked.pages,
        scanStatus: 'SKIPPED',
      },
    });
    // Replacing in a draft removes the earlier file for this slot
    const previous = app.documents.filter((d) => d.requirementId === req.id);
    const doc = await this.prisma.applicationDocument.create({
      data: { applicationId: app.id, versionNo: app.currentVersion, requirementId: req.id, fileId: stored.id },
    });
    for (const p of previous) await this.removeDraftDocument(p.id, p.fileId, p.file.storedName);
    await this.prisma.application.update({ where: { id }, data: { updatedAt: new Date() } });
    await this.audit.record({ action: 'DOCUMENT_UPLOADED', entity: 'Application', entityId: id, userId, role: 'APPLICANT', newValue: { requirement: req.code, file: stored.id }, client });
    return {
      id: doc.id,
      requirementId: req.id,
      fileId: stored.id,
      originalName: stored.originalName,
      sizeBytes: stored.sizeBytes,
      pages: stored.pages,
      uploadedAt: doc.createdAt.toISOString(),
    };
  }

  async deleteDocument(userId: string, id: string, docId: string) {
    const app = await this.owned(userId, id);
    if (app.status !== 'SAVED') throw conflict('This application has been submitted and can no longer be edited.', { code: 'NOT_EDITABLE' });
    const doc = app.documents.find((d) => d.id === docId);
    if (!doc) throw notFound('Document not found.');
    await this.removeDraftDocument(doc.id, doc.fileId, doc.file.storedName);
    return { deleted: true };
  }

  private async removeDraftDocument(docId: string, fileId: string, storedName: string) {
    await this.prisma.applicationDocument.delete({ where: { id: docId } });
    const stillUsed = await this.prisma.applicationDocument.count({ where: { fileId } });
    if (!stillUsed) {
      await this.prisma.storedFile.delete({ where: { id: fileId } }).catch(() => undefined);
      await this.storage.delete(storedName).catch(() => undefined);
    }
  }

  // ───────────────────────── Submit ─────────────────────────

  /**
   * Submit to the Mission (PRD §7.8 step 4): re-validates everything [BR-A5-01], checks the service is
   * still offered [BR-A5-05], fixes the fee in force [BR-A5-04], then auto-assigns an officer (PRD §5).
   */
  async submit(userId: string, id: string, declaration: boolean, client: ClientInfo) {
    if (!declaration) throw badRequest('Tick the declaration to submit.', { declaration: 'Tick the declaration to submit.' });
    const app = await this.owned(userId, id);
    await this.assertCanApply(userId);
    if (app.status !== 'SAVED') throw conflict('This application has already been submitted.', { code: 'INVALID_TRANSITION' });

    const ms = await this.prisma.missionService.findUnique({ where: { id: app.missionServiceId }, include: { service: true, mission: true } });
    if (!ms?.active || !ms.service.active || !ms.mission.active) {
      throw new AppError(409, 'This service is no longer offered at this Mission, so the application cannot be submitted.', { code: 'SERVICE_INACTIVE' });
    }

    const schema = this.schemaOf(app);
    const formErrors = validateForm(schema, (app.versions[0].formData ?? {}) as FormData);
    const missingDocs = app.missionService.documentRequirements.filter((r) => r.mandatory && !app.documents.some((d) => d.requirementId === r.id));
    if (Object.keys(formErrors).length || missingDocs.length) {
      throw badRequest('Some required information is missing.', {
        ...formErrors,
        ...Object.fromEntries(missingDocs.map((r) => [`doc:${r.code}`, `Upload “${r.name}”`])),
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await this.workflow.transition(tx, id, 'SUBMIT', { userId, role: 'APPLICANT' }, {
        client,
        data: { submittedAt: now, feeAmountAtSubmission: ms.feeAmount, feeCurrency: ms.feeCurrency },
      });
      await tx.applicationVersion.update({ where: { id: app.versions[0].id }, data: { submittedAt: now } });
      const officer = await this.pickOfficer(tx, app.missionId);
      if (officer) {
        await this.workflow.transition(tx, id, 'AUTO_ASSIGN', { userId: null, role: 'SYSTEM' }, { data: { assignedOfficerId: officer.userId } });
      }
      return { officer };
    });

    await this.audit.record({ action: 'SUBMITTED', entity: 'Application', entityId: id, userId, role: 'APPLICANT', missionId: app.missionId, client });
    const applicant = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { applicantProfile: true } });
    const vars = { applicationNo: app.applicationNo, service: app.service.name, mission: app.mission.name };
    await this.mail.send('SUBMITTED_APPLICANT', applicant.email, { ...vars, name: applicant.applicantProfile?.firstName ?? '', link: `${config.appBaseUrl}/applications/${id}` }, { applicationId: id });
    if (result.officer) {
      await this.mail.send('ASSIGNED_OFFICER', result.officer.user.email, { ...vars, name: result.officer.fullName.split(' ')[0], link: `${config.appBaseUrl}/officer/applications/${id}` }, { applicationId: id });
    } else {
      this.log.warn(`No active officer at Mission ${app.mission.code}; ${app.applicationNo} stays SUBMITTED`);
    }
    const fresh = await this.prisma.application.findUniqueOrThrow({ where: { id } });
    return { id, applicationNo: fresh.applicationNo, status: fresh.status, submittedAt: iso(fresh.submittedAt) };
  }

  /** Round-robin by lowest pending count; ties go to the officer with fewer assignments overall (PRD §5). */
  private async pickOfficer(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0], missionId: string) {
    const officers = await tx.officerProfile.findMany({ where: { missionId, active: true, user: { status: 'ACTIVE' } }, include: { user: true } });
    if (!officers.length) return null;
    const scored = await Promise.all(
      officers.map(async (o) => ({
        o,
        pending: await tx.application.count({ where: { assignedOfficerId: o.userId, status: { in: PENDING_FOR_OFFICER } } }),
        total: await tx.application.count({ where: { assignedOfficerId: o.userId } }),
      })),
    );
    scored.sort((a, b) => a.pending - b.pending || a.total - b.total || a.o.userId.localeCompare(b.o.userId));
    return scored[0].o;
  }

  // ───────────────────────── Reading ─────────────────────────

  /** Applicant card and "I am the father / mother" values, from the profile (PRD §7.8 step 2). */
  async applicantData(userId: string): Promise<Pick<ApplicationDetail, 'applicant' | 'prefill'>> {
    const profile = await this.prisma.applicantProfile.findUniqueOrThrow({ where: { userId }, include: { user: true } });
    const cur = (profile.currentAddress ?? {}) as Record<string, string>;
    const perm = (profile.permanentAddressIndia ?? {}) as Record<string, string>;
    const join = (o: Record<string, string>, keys: string[]) => keys.map((k) => o[k]).filter(Boolean).join(', ').slice(0, 100);
    const name = [profile.firstName, profile.surname].filter(Boolean).join(' ');
    return {
      applicant: { name, passportNo: profile.passportNo, dob: toDmy(profile.dob), email: profile.user.email, mobile: profile.mobile, nationality: profile.nationality },
      prefill: {
        name,
        nationality: profile.nationality === 'INDIA' ? 'India' : profile.nationality.charAt(0) + profile.nationality.slice(1).toLowerCase(),
        passportNo: profile.passportNo,
        passportIssueDate: toDmy(profile.passportIssueDate),
        passportIssuePlace: profile.passportIssuePlace ?? '',
        passportExpiryDate: toDmy(profile.passportExpiryDate),
        presentAddress: join(cur, ['line1', 'line2', 'city', 'state', 'postalCode', 'country']),
        permanentAddressIndia: join(perm, ['line1', 'line2', 'city', 'district', 'state', 'pin']),
      },
    };
  }

  async detail(userId: string, id: string): Promise<ApplicationDetail> {
    const app = await this.owned(userId, id);
    const { applicant, prefill } = await this.applicantData(userId);
    const ms = app.missionService;
    const age = Math.floor((Date.now() - app.updatedAt.getTime()) / 86_400_000);
    const objection = app.status === 'OBJECTION_RAISED' && app.objections[0] ? app.objections[0] : null;

    return {
      id: app.id,
      applicationNo: app.applicationNo,
      status: app.status,
      service: { id: app.service.id, code: app.service.code, name: app.service.name },
      mission: { id: app.mission.id, code: app.mission.code, name: app.mission.name, address: app.mission.address, workingHours: app.mission.workingHours, timezone: app.mission.timezone },
      missionServiceId: ms.id,
      fee: app.feeAmountAtSubmission
        ? { amount: Number(app.feeAmountAtSubmission), currency: app.feeCurrency ?? ms.feeCurrency, atSubmission: true }
        : { amount: Number(ms.feeAmount), currency: ms.feeCurrency, atSubmission: false },
      submittedAt: iso(app.submittedAt),
      updatedAt: app.updatedAt.toISOString(),
      createdAt: app.createdAt.toISOString(),
      currentVersion: app.currentVersion,
      formSchema: this.schemaOf(app),
      formData: (app.versions[0]?.formData ?? {}) as FormData,
      requirements: ms.documentRequirements.map((r) => ({ id: r.id, code: r.code, name: r.name, instruction: r.instruction, mandatory: r.mandatory, maxSizeMb: r.maxSizeMb, allowedTypes: r.allowedTypes })),
      documents: app.documents.map((d) => ({
        id: d.id,
        requirementId: d.requirementId,
        fileId: d.fileId,
        originalName: d.file.originalName,
        sizeBytes: d.file.sizeBytes,
        pages: d.file.pages,
        uploadedAt: d.createdAt.toISOString(),
      })),
      timeline: this.timeline(app.statusHistory),
      applicant,
      prefill,
      editable: app.status === 'SAVED',
      draftExpiresInDays: app.status === 'SAVED' ? Math.max(0, DRAFT_RETENTION_DAYS - age) : null,
      objection: objection
        ? {
            raisedAt: objection.raisedAt.toISOString(),
            remarks: objection.remarks,
            flaggedFields: (objection.flaggedFields as string[]) ?? [],
            flaggedDocuments: (objection.flaggedDocuments as string[]) ?? [],
          }
        : null,
      receipts: (await this.prisma.receipt.findMany({ where: { applicationId: app.id }, orderBy: { issuedAt: 'desc' } })).map((r) => ({
        id: r.id,
        type: r.type,
        fileId: r.fileId,
        issuedAt: r.issuedAt.toISOString(),
        status: r.status,
      })),
    };
  }

  /** Public timeline: status changes with public remarks only – internal remarks never leave the Mission [BR-A10-03]. */
  private timeline(history: { at: Date; toStatus: ApplicationStatus; actorRole: string; publicRemarks: string | null }[]): TimelineEntry[] {
    return history.map((h) => ({
      at: h.at.toISOString(),
      status: h.toStatus,
      label: STATUS_LABEL[h.toStatus],
      by: h.actorRole === 'APPLICANT' ? 'You' : h.actorRole === 'OFFICER' ? 'Consular officer' : 'eSeva',
      remarks: h.publicRemarks,
    }));
  }

  /** My Applications (PRD §7.9): tabs with counts, search, filters; applications needing action first [BR-A6-04]. */
  async list(userId: string, q: { tab?: string; q?: string; serviceId?: string; from?: string; to?: string; page?: string }): Promise<ApplicationList> {
    const tab = (q.tab && q.tab in APPLICATION_TABS ? q.tab : 'all') as ApplicationTab;
    const base = { applicantId: userId, deletedAt: null };
    const rows = await this.prisma.application.findMany({ where: base, include: { service: true, mission: true }, orderBy: { updatedAt: 'desc' } });

    const counts = Object.fromEntries(
      Object.entries(APPLICATION_TABS).map(([k, t]) => [k, t.statuses ? rows.filter((r) => (t.statuses as readonly string[]).includes(r.status)).length : rows.length]),
    ) as Record<ApplicationTab, number>;

    const search = q.q?.trim().toLowerCase();
    const from = q.from ? new Date(`${q.from}T00:00:00Z`) : null;
    const to = q.to ? new Date(`${q.to}T23:59:59Z`) : null;
    const statuses = APPLICATION_TABS[tab].statuses as readonly string[] | null;
    const filtered = rows
      .filter((r) => !statuses || statuses.includes(r.status))
      .filter((r) => !search || r.applicationNo.toLowerCase().includes(search) || r.service.name.toLowerCase().includes(search))
      .filter((r) => !q.serviceId || r.serviceId === q.serviceId)
      .filter((r) => !from || (r.submittedAt ?? r.createdAt) >= from)
      .filter((r) => !to || (r.submittedAt ?? r.createdAt) <= to);
    const needs = (s: string) => (s === 'OBJECTION_RAISED' || s === 'APPROVED' ? 0 : s === 'SAVED' ? 1 : 2);
    filtered.sort((a, b) => needs(a.status) - needs(b.status) || b.updatedAt.getTime() - a.updatedAt.getTime());

    const pageSize = 20;
    const page = Math.max(1, Number(q.page) || 1);
    const services = [...new Map(rows.map((r) => [r.serviceId, { id: r.serviceId, name: r.service.name }])).values()];
    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
        id: r.id,
        applicationNo: r.applicationNo,
        service: r.service.name,
        mission: r.mission.name,
        submittedOn: r.submittedAt?.toISOString().slice(0, 10) ?? null,
        updatedOn: r.updatedAt.toISOString().slice(0, 10),
        status: r.status,
        nextAction: nextActionFor(r.status),
      })),
      counts,
      total: filtered.length,
      page,
      pageSize,
      services,
    };
  }

  // ───────────────────────── Draft clean-up (cron) ─────────────────────────

  /** Daily: reminder 7 days before, then soft-delete drafts not updated for 30 days [BR-A4-08]. */
  async cleanUpDrafts() {
    const day = 86_400_000;
    const now = Date.now();
    const remindBefore = new Date(now - (DRAFT_RETENTION_DAYS - DRAFT_REMINDER_DAYS_BEFORE) * day);
    const remindAfter = new Date(remindBefore.getTime() - day);
    const reminders = await this.prisma.application.findMany({
      where: { status: 'SAVED', deletedAt: null, updatedAt: { lt: remindBefore, gte: remindAfter } },
      include: { applicant: { include: { applicantProfile: true } } },
    });
    for (const a of reminders) {
      await this.mail.send('DRAFT_EXPIRY_REMINDER', a.applicant.email, { name: a.applicant.applicantProfile?.firstName ?? '', applicationNo: a.applicationNo, link: `${config.appBaseUrl}/apply/${a.id}` }, { applicationId: a.id });
    }
    const expired = await this.prisma.application.updateMany({
      where: { status: 'SAVED', deletedAt: null, updatedAt: { lt: new Date(now - DRAFT_RETENTION_DAYS * day) } },
      data: { deletedAt: new Date() },
    });
    return { reminded: reminders.length, deleted: expired.count };
  }
}

/** Server-side names: users no longer need to avoid dots or special characters in file names. */
function safeName(original: string, convertedFrom?: string) {
  const base = (original || 'document').replace(/[^\w .()-]+/g, '_').slice(0, 120);
  return convertedFrom ? `${base.replace(/\.(jpe?g|png)$/i, '')}.pdf` : base;
}
