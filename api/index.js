// Vercel serverless entry for the NestJS API (built to apps/api/dist by `npm run vercel-build`).
// All /api/* requests are rewritten here (see vercel.json); Nest routes them under /api/v1.
const { handler } = require('../apps/api/dist/serverless.js');

module.exports = handler;
