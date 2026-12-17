/** Thin fetch wrapper for /api/v1: cookies, CSRF header, one silent refresh on an expired access token. */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public fieldErrors?: Record<string, string>,
    public data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const BASE = '/api/v1';
let csrfReady: Promise<void> | null = null;
let refreshing: Promise<boolean> | null = null;
/** Called whenever the server says the session is over (shows login again). */
let onSessionEnded: (() => void) | null = null;
export const setSessionEndedHandler = (fn: () => void) => {
  onSessionEnded = fn;
};
/** Last time we talked to the server; used to keep an active user's session alive. */
export let lastServerContact = Date.now();

const readCookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.split('=')[1];

async function ensureCsrf() {
  if (readCookie('eseva_csrf')) return;
  csrfReady ??= fetch(`${BASE}/auth/csrf`, { credentials: 'same-origin' }).then(() => undefined);
  await csrfReady;
  csrfReady = null;
}

async function raw(method: string, path: string, body?: unknown) {
  const unsafe = method !== 'GET';
  if (unsafe) await ensureCsrf();
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(unsafe ? { 'X-CSRF-Token': readCookie('eseva_csrf') ?? '' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  lastServerContact = Date.now();
  return res;
}

async function toError(res: Response) {
  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  const message =
    typeof data.message === 'string'
      ? data.message
      : res.status >= 500
        ? 'Something went wrong on our side. Please try again in a few minutes.'
        : 'The request could not be completed.';
  return new ApiError(res.status, message, data.code as string | undefined, data.fieldErrors as Record<string, string> | undefined, data);
}

export async function refreshSession(): Promise<boolean> {
  refreshing ??= raw('POST', '/auth/refresh').then((r) => r.ok);
  const ok = await refreshing;
  refreshing = null;
  return ok;
}

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res = await raw(method, path, body);
  if (res.status === 401) {
    const err = await toError(res.clone());
    if (err.code === 'TOKEN_EXPIRED' && (await refreshSession())) {
      res = await raw(method, path, body);
    } else if (err.code === 'SESSION_EXPIRED') {
      onSessionEnded?.();
    }
  }
  if (res.status === 403) {
    const err = await toError(res.clone());
    if (err.code === 'CSRF') {
      // Cookie was lost (e.g. cleared): get a new one and retry once
      document.cookie = 'eseva_csrf=; Max-Age=0; path=/';
      await ensureCsrf();
      res = await raw(method, path, body);
    }
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T>(path: string, body?: unknown) => api<T>('POST', path, body ?? {});
export const put = <T>(path: string, body?: unknown) => api<T>('PUT', path, body ?? {});
