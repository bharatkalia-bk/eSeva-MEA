import { PDFDocument, PDFArray, PDFRawStream, PDFStream } from 'pdf-lib';

export type CheckedFile = { mimeType: 'application/pdf'; pdf: Buffer; pages: number; convertedFrom?: 'image/jpeg' | 'image/png' };

export class FileRejected extends Error {}

const MIME_LABEL: Record<string, string> = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' };

/** Detects the real file type from its first bytes, not its name [BR-A4-02]. */
export function sniff(buf: Buffer): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/**
 * Upload checks (PRD §7.8 step 3): real type, size [BR-A4-03], PDF opens, is not password-protected
 * and not blank [F7]. Images become a one-page A4 PDF so officers always get PDFs.
 */
export async function checkUpload(buf: Buffer, opts: { maxSizeMb: number; allowedTypes: string[] }): Promise<CheckedFile> {
  const mb = buf.length / 1024 / 1024;
  if (buf.length > opts.maxSizeMb * 1024 * 1024) {
    throw new FileRejected(`This file is ${mb.toFixed(1)} MB. The limit is ${opts.maxSizeMb} MB – reduce the size or scan at a lower resolution.`);
  }
  if (buf.length === 0) throw new FileRejected('This file is empty.');
  const type = sniff(buf);
  if (!type || !opts.allowedTypes.includes(type)) {
    const allowed = opts.allowedTypes.map((t) => MIME_LABEL[t] ?? t).join(', ');
    throw new FileRejected(`This file is not a real ${allowed} file. Upload a ${allowed} file (the type is checked from the file’s content, not its name).`);
  }

  if (type === 'application/pdf') {
    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(buf, { updateMetadata: false });
    } catch (e) {
      if (/encrypt/i.test((e as Error).message)) throw new FileRejected('This PDF is password-protected. Remove the password and upload it again.');
      throw new FileRejected('This PDF could not be opened. It may be damaged – save or scan it again.');
    }
    if (doc.isEncrypted) throw new FileRejected('This PDF is password-protected. Remove the password and upload it again.');
    let pages: number;
    let empty: boolean;
    try {
      pages = doc.getPageCount();
      empty = pages === 0 || doc.getPages().every((p) => pageIsEmpty(p.node.Contents()));
    } catch {
      // pdf-lib parses leniently; a broken page tree only fails here
      throw new FileRejected('This PDF could not be opened. It may be damaged – save or scan it again.');
    }
    if (empty) throw new FileRejected('This PDF has no content. Check that you chose the right file.');
    return { mimeType: 'application/pdf', pdf: buf, pages };
  }

  // JPG / PNG → single-page A4 PDF, image scaled to fit with a margin
  const doc = await PDFDocument.create();
  const img = type === 'image/jpeg' ? await doc.embedJpg(buf) : await doc.embedPng(buf);
  const page = doc.addPage([595.28, 841.89]);
  const margin = 28;
  const scale = Math.min((page.getWidth() - margin * 2) / img.width, (page.getHeight() - margin * 2) / img.height, 1);
  const w = img.width * scale;
  const h = img.height * scale;
  page.drawImage(img, { x: (page.getWidth() - w) / 2, y: (page.getHeight() - h) / 2, width: w, height: h });
  return { mimeType: 'application/pdf', pdf: Buffer.from(await doc.save()), pages: 1, convertedFrom: type };
}

function pageIsEmpty(contents: PDFStream | PDFArray | undefined): boolean {
  if (!contents) return true;
  if (contents instanceof PDFArray) return contents.size() === 0;
  if (contents instanceof PDFRawStream) return contents.getContents().length === 0;
  return false;
}
