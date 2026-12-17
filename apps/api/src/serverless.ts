import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './create-app.js';

/** Vercel function entry: the Nest app is created once per warm instance and reused. */
let cached: ((req: IncomingMessage, res: ServerResponse) => void) | undefined;

export async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!cached) {
    const app = await createApp();
    await app.init();
    cached = app.getHttpAdapter().getInstance();
  }
  cached!(req, res);
}
