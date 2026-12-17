import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Icon } from '../ui/Icon';
import styles from './Officer.module.css';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Doc = Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;

/**
 * Built-in document viewer for officers (PRD §8.4, SOW O3): page navigation, zoom, fit width, rotate,
 * keyboard shortcuts (← → pages, + − zoom, 0 fit width, R rotate). No download needed.
 */
export function PdfViewer({ url, title }: { url: string | null; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState<number | 'fit'>('fit');
  const [rotation, setRotation] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const fitScale = useRef(1);
  const task = useRef<ReturnType<Awaited<ReturnType<Doc['getPage']>>['render']> | null>(null);

  useEffect(() => {
    setDoc(null);
    setPage(1);
    setRotation(0);
    setScale('fit');
    setError('');
    if (!url) return;
    const loading = pdfjs.getDocument({ url, withCredentials: true });
    loading.promise.then(setDoc, () => setError('This document could not be displayed. Use “Open in new tab”.'));
    return () => {
      void loading.destroy();
    };
  }, [url]);

  const render = useCallback(async () => {
    if (!doc || !canvas.current || !wrap.current) return;
    const p = await doc.getPage(page);
    const base = p.getViewport({ scale: 1, rotation });
    const s = scale === 'fit' ? Math.max(0.2, (wrap.current.clientWidth - 24) / base.width) : scale;
    if (scale === 'fit') fitScale.current = s;
    const vp = p.getViewport({ scale: s * (window.devicePixelRatio || 1), rotation });
    const c = canvas.current;
    // Only one render per canvas at a time: cancel the previous one (resize, zoom, page change)
    task.current?.cancel();
    c.width = vp.width;
    c.height = vp.height;
    c.style.width = `${vp.width / (window.devicePixelRatio || 1)}px`;
    c.style.height = `${vp.height / (window.devicePixelRatio || 1)}px`;
    const t = p.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp });
    task.current = t;
    try {
      await t.promise;
    } catch {
      return; // cancelled by a newer render
    }
    if (task.current === t) task.current = null;
    setStatus(`Page ${page} of ${doc.numPages}, ${scale === 'fit' ? 'fit to width' : `${Math.round(s * 100)}%`}${rotation ? `, rotated ${rotation}°` : ''}`);
  }, [doc, page, scale, rotation]);

  useEffect(() => {
    void render();
  }, [render]);

  useEffect(() => {
    const ro = new ResizeObserver(() => scale === 'fit' && void render());
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [render, scale]);

  const zoom = (f: number) => setScale((s) => Math.min(4, Math.max(0.25, (s === 'fit' ? fitScale.current : s) * f)));
  const pages = doc?.numPages ?? 0;

  if (!url) return <div className={styles.viewerEmpty}>Choose a document to view it here.</div>;
  return (
    <div className={styles.viewer} role="region" aria-label={`Document viewer: ${title}`}>
      <div className={styles.viewerBar} role="toolbar" aria-label="Viewer controls">
        <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} aria-label="Previous page">
          ‹
        </button>
        <span aria-hidden="true">
          {pages ? `${page} / ${pages}` : '–'}
        </span>
        <button type="button" onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} aria-label="Next page">
          ›
        </button>
        <span className={styles.sep} aria-hidden="true" />
        <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in">
          +
        </button>
        <button type="button" onClick={() => setScale('fit')} aria-pressed={scale === 'fit'}>
          Fit width
        </button>
        <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)}>
          Rotate
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer" className={styles.openNew}>
          <Icon name="download" size={16} /> Open in new tab<span className="sr-only"> (opens in new tab)</span>
        </a>
      </div>
      {/* The page area scrolls when zoomed, so it is focusable; it also takes the keyboard shortcuts */}
      <div
        ref={wrap}
        className={styles.canvasWrap}
        tabIndex={0}
        role="group"
        aria-label={`${title}, page ${page} of ${pages || '…'}. Page Up and Page Down change page, plus and minus zoom, 0 fits width, R rotates.`}
        onKeyDown={(e) => {
          if (e.key === 'PageDown' || (e.key === 'ArrowRight' && scale === 'fit')) setPage((p) => Math.min(pages, p + 1));
          else if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && scale === 'fit')) setPage((p) => Math.max(1, p - 1));
          else if (e.key === '+' || e.key === '=') zoom(1.25);
          else if (e.key === '-') zoom(0.8);
          else if (e.key === '0') setScale('fit');
          else if (e.key.toLowerCase() === 'r') setRotation((r) => (r + 90) % 360);
          else return;
          e.preventDefault();
        }}
      >
        {error ? <p className={styles.viewerError}>{error}</p> : <canvas ref={canvas} role="img" aria-label={`${title}, page ${page} of ${pages || '…'}`} />}
      </div>
      <p className="sr-only" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
