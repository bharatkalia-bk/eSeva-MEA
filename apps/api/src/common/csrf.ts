import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { randomToken, safeEqual } from './crypto.js';

export const CSRF_COOKIE = 'eseva_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Double-submit CSRF protection (PRD §9.4, §12): a random token in a readable cookie must be
 * echoed in the X-CSRF-Token header on every state-changing request. Works alongside SameSite=Strict.
 */
export function csrf(req: Request, res: Response, next: NextFunction) {
  let token: string | undefined = req.cookies?.[CSRF_COOKIE];
  if (!token) {
    token = randomToken(24);
    res.cookie(CSRF_COOKIE, token, { httpOnly: false, secure: config.cookieSecure, sameSite: 'strict', path: '/' });
  }
  if (UNSAFE.has(req.method)) {
    const header = String(req.headers[CSRF_HEADER] ?? '');
    if (!req.cookies?.[CSRF_COOKIE] || !header || !safeEqual(header, req.cookies[CSRF_COOKIE])) {
      res.status(403).json({ message: 'Your page has expired. Refresh the page and try again.', code: 'CSRF' });
      return;
    }
  }
  next();
}
