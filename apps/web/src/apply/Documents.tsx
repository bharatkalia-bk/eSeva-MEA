import { useRef, useState, type DragEvent } from 'react';
import type { DocumentRequirementInfo, UploadedDocument } from '@eseva/shared';
import { api } from '../api/client';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { fmtSize } from './types';
import styles from './Apply.module.css';

const readCookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.split('=')[1] ?? '';

/** Multipart upload with progress (fetch cannot report upload progress). */
function uploadFile(url: string, requirementId: string, file: File, onProgress: (pct: number) => void) {
  return new Promise<UploadedDocument>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-CSRF-Token', readCookie('eseva_csrf'));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let body: { message?: string; fieldErrors?: { file?: string } } & UploadedDocument;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        return reject(new Error(xhr.status === 413 ? 'This file is too large.' : 'The upload failed. Please try again.'));
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new Error(body.fieldErrors?.file ?? body.message ?? 'The upload failed. Please try again.'));
    };
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    const fd = new FormData();
    fd.append('requirementId', requirementId);
    fd.append('file', file);
    xhr.send(fd);
  });
}

/**
 * Step 3 – Documents (PRD §7.8): one card per required document, drag-and-drop or Choose file,
 * View / Replace / Remove, progress bar, and a counter of mandatory documents uploaded.
 */
export function Documents({
  applicationId,
  requirements,
  documents,
  onChange,
  flaggedDocuments = [],
  respond = false,
}: {
  applicationId: string;
  requirements: DocumentRequirementInfo[];
  documents: UploadedDocument[];
  onChange: () => Promise<unknown>;
  flaggedDocuments?: string[];
  /** Objection response: documents already sent can only be replaced; a new upload can be undone */
  respond?: boolean;
}) {
  const mandatory = requirements.filter((r) => r.mandatory);
  const done = mandatory.filter((r) => documents.some((d) => d.requirementId === r.id)).length;
  const [viewing, setViewing] = useState<UploadedDocument | null>(null);

  return (
    <div className={styles.stack}>
      <div className={styles.infoBox}>
        <Icon name="alert" size={20} />
        <p>
          Upload each document in its own slot. Accepted: PDF, JPG or PNG, up to 2 MB each. Images are converted to PDF automatically. File names do not
          matter – you can keep dots and spaces in them.
        </p>
      </div>
      <p className={styles.counter} aria-live="polite">
        <strong>
          {done} of {mandatory.length}
        </strong>{' '}
        mandatory documents uploaded
      </p>
      <ul className={styles.uploadList}>
        {requirements.map((r) => (
          <UploadCard
            key={r.id}
            applicationId={applicationId}
            req={r}
            doc={documents.find((d) => d.requirementId === r.id)}
            flagged={flaggedDocuments.includes(r.code)}
            respond={respond}
            onChange={onChange}
            onView={setViewing}
          />
        ))}
      </ul>
      <DocumentViewer doc={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}

function UploadCard({
  applicationId,
  req,
  doc,
  flagged,
  respond,
  onChange,
  onView,
}: {
  applicationId: string;
  req: DocumentRequirementInfo;
  doc?: UploadedDocument;
  flagged: boolean;
  respond: boolean;
  onChange: () => Promise<unknown>;
  onView: (d: UploadedDocument) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState('');
  const headingId = `doc-${req.id}`;
  const errorId = `doc-err-${req.id}`;

  const send = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setStatus(`Uploading ${file.name}…`);
    setProgress(0);
    try {
      await uploadFile(`/api/v1/applications/${applicationId}/documents`, req.id, file, setProgress);
      await onChange();
      setStatus(`${req.name} uploaded.`);
    } catch (e) {
      setError((e as Error).message);
      setStatus('');
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    if (!doc) return;
    await api('DELETE', `/applications/${applicationId}/documents/${doc.id}`);
    await onChange();
    setStatus(respond ? `New ${req.name} removed. The copy you sent before is kept.` : `${req.name} removed.`);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void send(e.dataTransfer.files[0]);
  };

  return (
    <li className={`${styles.uploadCard} ${doc ? styles.uploaded : ''} ${flagged ? styles.flagged : ''}`} aria-labelledby={headingId}>
      <div className={styles.uploadHead}>
        <div>
          <h4 id={headingId} className={styles.h4}>
            {req.name}
          </h4>
          <p className={styles.muted}>{req.instruction}</p>
          {flagged && <p className={styles.flagNote}>⚠ The officer asked you to replace this document</p>}
          {respond && doc?.pending && <p className={styles.newNote}>New file – sent to the Mission when you resubmit</p>}
        </div>
        <span className={req.mandatory ? styles.tagMandatory : styles.tagOptional}>{req.mandatory ? 'Mandatory' : 'Optional'}</span>
      </div>

      <input
        ref={input}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void send(e.target.files?.[0])}
      />

      {doc ? (
        <div className={styles.fileRow}>
          <Icon name="check" size={20} />
          <span className={styles.fileName}>
            {doc.originalName}
            <span className={styles.muted}>
              {' '}
              · {fmtSize(doc.sizeBytes)}
              {doc.pages ? ` · ${doc.pages} page${doc.pages === 1 ? '' : 's'}` : ''}
            </span>
          </span>
          <div className={styles.fileActions}>
            <Button size="sm" variant="secondary" onClick={() => onView(doc)}>
              View<span className="sr-only"> {req.name}</span>
            </Button>
            <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
              Replace<span className="sr-only"> {req.name}</span>
            </Button>
            {(!respond || doc.pending) && (
              <Button size="sm" variant="secondary" onClick={() => void remove()}>
                {respond ? 'Undo replacement' : 'Remove'}
                <span className="sr-only"> {req.name}</span>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div
          className={`${styles.dropZone} ${over ? styles.dropOver : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <Icon name="download" size={22} />
          <span>Drag a file here, or</span>
          <Button size="sm" variant="secondary" onClick={() => input.current?.click()} aria-describedby={error ? errorId : undefined}>
            Choose file<span className="sr-only"> for {req.name}</span>
          </Button>
        </div>
      )}

      {progress !== null && (
        <div className={styles.progress} role="progressbar" aria-label={`Uploading ${req.name}`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && (
        <p id={errorId} className={styles.uploadError} role="alert">
          <Icon name="alert" size={16} /> {error}
        </p>
      )}
      <span className="sr-only" role="status">
        {status}
      </span>
    </li>
  );
}

/** Viewer modal: the PDF opens in the browser's own viewer through the authorised file endpoint. */
export function DocumentViewer({ doc, onClose }: { doc: UploadedDocument | null; onClose: () => void }) {
  return (
    <Modal open={!!doc} title={doc?.originalName ?? ''} onClose={onClose} wide>
      {doc && (
        <div className={styles.viewer}>
          <iframe title={`Preview of ${doc.originalName}`} src={`/api/v1/files/${doc.fileId}`} />
          <p>
            <a href={`/api/v1/files/${doc.fileId}?download=1`}>Download {doc.originalName}</a>
          </p>
        </div>
      )}
    </Modal>
  );
}
