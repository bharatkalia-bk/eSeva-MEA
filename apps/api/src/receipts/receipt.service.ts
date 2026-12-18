import { Controller, Get, Global, Injectable, Module, Param, ParseUUIDPipe, Res, UseGuards } from '@nestjs/common';
import { localTime, zoneName, type ReceiptsByApplication } from '@eseva/shared';
import type { Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { randomToken } from '../common/crypto.js';
import { Client, notFound, type ClientInfo } from '../common/http.js';
import { AuditService } from '../common/audit.service.js';
import { AuthModule } from '../auth/auth.controller.js';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/session.service.js';
import { StorageService } from '../files/storage.service.js';
import { PrismaService } from '../prisma.service.js';

const require = createRequire(import.meta.url);
const FONT = require.resolve('@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff');
const FONT_BOLD = require.resolve('@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff');
const LOGO = [path.resolve(fileURLToPath(new URL('../../../../design/mea-logo.png', import.meta.url))), path.resolve('design/mea-logo.png'), path.resolve('../../design/mea-logo.png')].find((p) => existsSync(p));

export type ReceiptContent = {
  title: 'Acknowledgement Receipt' | 'Appointment Receipt';
  applicationNo: string;
  applicantName: string;
  passportNo: string;
  service: string;
  mission: string;
  rows: [string, string][];
  qrToken: string;
  duplicate?: boolean;
  notes?: string[];
};

/**
 * Receipt PDFs with a unique QR code [BR-A8-01, BR-A9-07]. Format follows PRD §7.13 until MEA's
 * sample is provided [BR-A8-02]. The QR opens the public verification page.
 */
export async function receiptPdf(c: ReceiptContent): Promise<Buffer> {
  const verifyUrl = `${config.appBaseUrl}/verify/${c.qrToken}`;
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 220, errorCorrectionLevel: 'M' });
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${c.title} – ${c.applicationNo}`, Author: 'eSeva' } });
    const chunks: Buffer[] = [];
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.registerFont('body', FONT);
    doc.registerFont('bold', FONT_BOLD);

    if (LOGO) doc.image(LOGO, 48, 40, { height: 44 });
    doc.moveTo(48, 96).lineTo(547, 96).lineWidth(3).strokeColor('#BFCDEF').stroke();
    if (c.duplicate) {
      doc.save().rotate(-30, { origin: [300, 420] }).font('bold').fontSize(80).fillColor('#DC3545').opacity(0.15).text('DUPLICATE', 80, 380).restore();
      doc.opacity(1);
    }
    doc.font('bold').fontSize(20).fillColor('#162F6A').text(c.title, 48, 116);
    doc.font('body').fontSize(10).fillColor('#606060').text(`${c.mission}${c.duplicate ? ' · DUPLICATE COPY' : ''}`);

    doc.image(qr, 400, 112, { width: 140 });
    doc.font('body').fontSize(8).fillColor('#606060').text('Scan to verify', 400, 256, { width: 140, align: 'center' });

    let y = 190;
    const row = (label: string, value: string) => {
      doc.font('bold').fontSize(9).fillColor('#606060').text(label.toUpperCase(), 48, y, { width: 330 });
      y = doc.y;
      doc.font('body').fontSize(12).fillColor('#150202').text(value || '—', 48, y, { width: 330 });
      y = doc.y + 8;
    };
    row('Application number', c.applicationNo);
    row('Applicant', c.applicantName);
    row('Passport number', c.passportNo);
    row('Service', c.service);
    for (const [l, v] of c.rows) row(l, v);

    y = Math.max(y, 290) + 6;
    for (const n of c.notes ?? []) {
      doc.font('body').fontSize(10).fillColor('#150202').text(`• ${n}`, 48, y, { width: 499 });
      y = doc.y + 4;
    }
    doc.font('body').fontSize(8).fillColor('#606060').text(`Verify this receipt at ${config.appBaseUrl}/verify – code ${c.qrToken}`, 48, 770, { width: 499 });
    doc.end();
  });
}

const fullDate = (d: Date, tz: string) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz });

/** Builds receipt content from the database, issues and stores receipts, and serves (duplicate) downloads. */
@Injectable()
export class ReceiptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** Receipt content (PRD §7.13). Rebuilt from stored data, so a re-download shows the same facts and QR. */
  async content(r: { type: 'ACKNOWLEDGEMENT' | 'APPOINTMENT'; applicationId: string; appointmentId: string | null; qrToken: string }, duplicate = false): Promise<ReceiptContent> {
    const app = await this.prisma.application.findUniqueOrThrow({
      where: { id: r.applicationId },
      include: {
        service: true,
        mission: true,
        applicant: { include: { applicantProfile: true } },
        decisions: { where: { type: 'APPROVED' }, orderBy: { at: 'desc' }, take: 1, include: { officer: { include: { officerProfile: true } } } },
        documents: { where: { replacedInVersion: null }, include: { requirement: true } },
      },
    });
    const p = app.applicant.applicantProfile;
    const tz = app.mission.timezone;
    const fee = `${app.feeCurrency ?? ''} ${app.feeAmountAtSubmission ?? ''}`.trim();
    const base = {
      applicationNo: app.applicationNo,
      applicantName: [p?.firstName, p?.surname].filter(Boolean).join(' '),
      passportNo: p?.passportNo ?? '',
      service: app.service.name,
      mission: app.mission.name,
      qrToken: r.qrToken,
      duplicate,
    };
    if (r.type === 'ACKNOWLEDGEMENT') {
      const d = app.decisions[0];
      return {
        ...base,
        title: 'Acknowledgement Receipt',
        rows: [
          ['Approval date', d ? d.at.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: tz }) : ''],
          ['Approving authority', `${d?.officer.officerProfile?.designation ?? 'Consular Officer'}, ${app.mission.name}`],
          ['Fee payable at the Mission', fee],
        ],
        notes: ['Book an appointment on eSeva and bring the original documents and the fee to the Mission.'],
      };
    }
    const a = await this.prisma.appointment.findUniqueOrThrow({ where: { id: r.appointmentId! } });
    const time = `${localTime(a.slotStart, tz)} – ${localTime(a.slotEnd, tz)} ${zoneName(a.slotStart, tz)}`;
    const docs = [...new Set(app.documents.map((x) => x.requirement.name))];
    return {
      ...base,
      title: 'Appointment Receipt',
      rows: [
        ['Appointment date', fullDate(a.slotStart, tz)],
        ['Time (Mission local time)', time],
        ['Mission address', app.mission.address],
        ['Fee payable at the Mission', fee],
      ],
      notes: ['Bring this receipt, your passport, the fee, and the originals of:', ...docs.map((n) => `   ${n}`)],
    };
  }

  async issue(applicationId: string, type: 'ACKNOWLEDGEMENT' | 'APPOINTMENT', appointmentId: string | null = null) {
    const app = await this.prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const qrToken = randomToken(18);
    const pdf = await receiptPdf(await this.content({ type, applicationId, appointmentId, qrToken }));
    const storedName = randomUUID().replace(/-/g, '');
    await this.storage.put(storedName, pdf);
    const file = await this.prisma.storedFile.create({
      data: {
        ownerUserId: app.applicantId,
        originalName: `${type === 'ACKNOWLEDGEMENT' ? 'Acknowledgement' : 'Appointment'}-${app.applicationNo.replace(/\//g, '-')}.pdf`,
        storedName,
        mimeType: 'application/pdf',
        sizeBytes: pdf.length,
        sha256: createHash('sha256').update(pdf).digest('hex'),
        pages: 1,
        scanStatus: 'CLEAN',
      },
    });
    const receipt = await this.prisma.receipt.create({ data: { applicationId, type, fileId: file.id, qrToken, status: 'VALID', appointmentId } });
    return { receipt, pdf, file };
  }

  /** Receipts & Downloads (PRD §7.13): grouped by application, newest first. */
  async list(userId: string): Promise<ReceiptsByApplication> {
    const apps = await this.prisma.application.findMany({
      where: { applicantId: userId, deletedAt: null, receipts: { some: {} } },
      include: { service: true, receipts: { orderBy: { issuedAt: 'desc' } } },
      orderBy: { updatedAt: 'desc' },
    });
    return apps.map((a) => ({
      applicationId: a.id,
      applicationNo: a.applicationNo,
      service: a.service.name,
      status: a.status,
      receipts: a.receipts.map((r) => ({ id: r.id, type: r.type, status: r.status, issuedAt: r.issuedAt.toISOString(), downloads: r.downloadCount })),
    }));
  }

  /**
   * Download for the owner: the stored original the first time, then a copy marked "DUPLICATE" with the same QR
   * code [BR-A8-03, BR-A9-08]. Cancelled or superseded receipts are marked too, so they cannot pass as valid.
   */
  async download(userId: string, id: string, client: ClientInfo) {
    const r = await this.prisma.receipt.findUnique({ where: { id }, include: { application: true, file: true } });
    if (!r || r.application.applicantId !== userId) throw notFound('Receipt not found.');
    const first = r.downloadCount === 0 && r.status === 'VALID' && r.file;
    const pdf = first ? await this.storage.get(r.file!.storedName) : await receiptPdf(await this.content(r, true));
    await this.prisma.receipt.update({ where: { id }, data: { downloadCount: { increment: 1 } } });
    await this.audit.record({ action: first ? 'RECEIPT_DOWNLOADED' : 'RECEIPT_DUPLICATE_DOWNLOADED', entity: 'Receipt', entityId: id, userId, role: 'APPLICANT', missionId: r.application.missionId, client });
    const name = `${r.type === 'ACKNOWLEDGEMENT' ? 'Acknowledgement' : 'Appointment'}-${r.application.applicationNo.replace(/\//g, '-')}${first ? '' : '-duplicate'}.pdf`;
    return { pdf, name };
  }
}

@Controller('receipts')
@UseGuards(AuthGuard)
@Roles('APPLICANT')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.receipts.list(u.userId);
  }

  @Get(':id/download')
  async download(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Client() c: ClientInfo, @Res() res: Response) {
    const { pdf, name } = await this.receipts.download(u.userId, id, c);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdf);
  }
}

@Global()
@Module({ imports: [AuthModule], controllers: [ReceiptsController], providers: [ReceiptService], exports: [ReceiptService] })
export class ReceiptModule {}
