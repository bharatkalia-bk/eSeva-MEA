import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { checkUpload, FileRejected, sniff } from './file-check.js';

const ALLOWED = { maxSizeMb: 2, allowedTypes: ['application/pdf', 'image/jpeg', 'image/png'] };

async function pdfWithText() {
  const doc = await PDFDocument.create();
  doc.addPage().drawText('Birth certificate');
  return Buffer.from(await doc.save());
}

// 1×1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

describe('upload checks [BR-A4-02, BR-A4-03, F7]', () => {
  it('detects types from content', () => {
    expect(sniff(Buffer.from('%PDF-1.7'))).toBe('application/pdf');
    expect(sniff(PNG)).toBe('image/png');
    expect(sniff(Buffer.from('MZ\x90\x00'))).toBeNull();
  });

  it('rejects an .exe renamed to .pdf', async () => {
    await expect(checkUpload(Buffer.from('MZ\x90\x00 this is a program'), ALLOWED)).rejects.toThrow(/not a real PDF, JPG, PNG file/);
  });

  it('rejects files over the size limit', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3 * 1024 * 1024)]);
    await expect(checkUpload(big, ALLOWED)).rejects.toThrow(/3\.0 MB\. The limit is 2 MB/);
  });

  it('rejects blank and broken PDFs', async () => {
    const blank = await PDFDocument.create();
    blank.addPage();
    await expect(checkUpload(Buffer.from(await blank.save()), ALLOWED)).rejects.toBeInstanceOf(FileRejected);
    await expect(checkUpload(Buffer.from('%PDF-1.7 garbage'), ALLOWED)).rejects.toThrow(/could not be opened/);
  });

  it('accepts a real PDF and converts images to PDF', async () => {
    const pdf = await checkUpload(await pdfWithText(), ALLOWED);
    expect(pdf).toMatchObject({ mimeType: 'application/pdf', pages: 1 });
    const img = await checkUpload(PNG, ALLOWED);
    expect(img.convertedFrom).toBe('image/png');
    expect(sniff(img.pdf)).toBe('application/pdf');
  });
});
