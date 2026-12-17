import { Global, Injectable, Module } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { randomToken } from '../common/crypto.js';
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

/** Issues and stores receipts (Receipt + StoredFile rows). */
@Injectable()
export class ReceiptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async issue(applicationId: string, type: 'ACKNOWLEDGEMENT' | 'APPOINTMENT', build: (qrToken: string) => ReceiptContent) {
    const app = await this.prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const qrToken = randomToken(18);
    const pdf = await receiptPdf(build(qrToken));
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
    const receipt = await this.prisma.receipt.create({ data: { applicationId, type, fileId: file.id, qrToken, status: 'VALID' } });
    return { receipt, pdf, file };
  }
}

@Global()
@Module({ providers: [ReceiptService], exports: [ReceiptService] })
export class ReceiptModule {}
