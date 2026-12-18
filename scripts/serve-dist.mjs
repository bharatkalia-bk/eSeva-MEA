// Serves the production web build (apps/web/dist) the way Vercel does: the headers from vercel.json, SPA fallback
// to index.html, and /api proxied to the local API. Used to test the real CSP and caching locally:
//   npm run build -w @eseva/web && node scripts/serve-dist.mjs   →  http://localhost:4173
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'apps/web/dist');
const vercel = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const PORT = Number(process.env.DIST_PORT ?? 4173);
const API = new URL(process.env.API_URL ?? 'http://localhost:3000');

// vercel.json sources are path-to-regexp patterns; the ones used here are plain regex groups
const rules = vercel.headers.map((h) => ({ re: new RegExp(`^${h.source}$`), headers: h.headers }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };

const applyHeaders = (pathname, res) => {
  for (const r of rules) if (r.re.test(pathname)) for (const h of r.headers) res.setHeader(h.key, h.value);
};

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    applyHeaders(url.pathname, res);
    if (url.pathname.startsWith('/api/')) {
      const p = http.request({ hostname: API.hostname, port: API.port, path: req.url, method: req.method, headers: { ...req.headers, host: API.host } }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      p.on('error', () => (res.writeHead(502), res.end('API not running')));
      req.pipe(p);
      return;
    }
    let file = path.join(dist, decodeURIComponent(url.pathname));
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`Production build on http://localhost:${PORT} (API → ${API.origin})`));
