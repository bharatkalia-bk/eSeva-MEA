// Vercel serverless entry for the NestJS API (built to apps/api/dist by `npm run vercel-build`).
// All /api/* requests are rewritten here (see vercel.json); Nest routes them under /api/v1.
// The API is an ES module (NestJS 12 is ESM-only), so it is loaded with a dynamic import.
let handlerPromise;

module.exports = async function handler(req, res) {
  handlerPromise ??= import('../apps/api/dist/serverless.js').then((m) => m.handler);
  const handle = await handlerPromise;
  return handle(req, res);
};
