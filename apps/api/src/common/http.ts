import {
  BadRequestException,
  createParamDecorator,
  HttpException,
  HttpStatus,
  type ArgumentMetadata,
  type ExecutionContext,
  type PipeTransform,
} from '@nestjs/common';
import type { Request } from 'express';
import type { ZodType } from 'zod';

/** Error body used everywhere: { message, fieldErrors? } so the web app can show field-level errors. */
export class AppError extends HttpException {
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super({ message, ...extra }, status);
  }
}

export const badRequest = (message: string, fieldErrors?: Record<string, string>) =>
  new AppError(HttpStatus.BAD_REQUEST, message, fieldErrors ? { fieldErrors } : undefined);
export const unauthorized = (message = 'Please log in to continue.', extra?: Record<string, unknown>) =>
  new AppError(HttpStatus.UNAUTHORIZED, message, extra);
export const forbidden = (message = 'You do not have permission to do this.', extra?: Record<string, unknown>) =>
  new AppError(HttpStatus.FORBIDDEN, message, extra);
export const conflict = (message: string, extra?: Record<string, unknown>) => new AppError(HttpStatus.CONFLICT, message, extra);
export const tooMany = (message: string) => new AppError(HttpStatus.TOO_MANY_REQUESTS, message);
export const notFound = (message = 'Not found.') => new AppError(HttpStatus.NOT_FOUND, message);

/** Validates the body with a shared Zod schema and returns field errors keyed by field name. */
export class ZodPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown, _meta: ArgumentMetadata): T {
    const r = this.schema.safeParse(value);
    if (r.success) return r.data;
    const fieldErrors: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const key = issue.path.join('.') || '_form';
      fieldErrors[key] ??= issue.message;
    }
    throw new BadRequestException({ message: 'Please correct the errors in the form.', fieldErrors });
  }
}

export type ClientInfo = { ip: string; userAgent: string };

/**
 * Client IP for audit and rate limits. On Vercel the platform sets x-real-ip / x-forwarded-for itself; anywhere else
 * those headers can be forged by the caller, so the socket address is used unless TRUST_PROXY=true.
 */
export function clientInfo(req: Request): ClientInfo {
  const behindProxy = !!process.env.VERCEL || process.env.TRUST_PROXY === 'true';
  const header = (name: string) => (req.headers[name] as string | undefined)?.split(',')[0]?.trim();
  const ip = (behindProxy ? header('x-real-ip') || header('x-forwarded-for') : undefined) || req.socket.remoteAddress || 'unknown';
  return { ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300) };
}

export const Client = createParamDecorator((_: unknown, ctx: ExecutionContext): ClientInfo => clientInfo(ctx.switchToHttp().getRequest()));
