import { createParamDecorator, Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { forbidden } from '../common/http.js';
import { ACCESS_COOKIE, SessionService, type AuthUser } from './session.service.js';

const ROLES_KEY = 'roles';
const PENDING_PW_KEY = 'allowPendingPasswordChange';

/** Restricts a route to these roles (RBAC at API level, PRD §12). */
export const Roles = (...roles: AuthUser['role'][]) => SetMetadata(ROLES_KEY, roles);
/** Route stays usable while the user must still change a seeded password [BR-ST-06]. */
export const AllowPendingPasswordChange = () => SetMetadata(PENDING_PW_KEY, true);

/** Requires a valid, non-idle session; puts the user on req.user. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    req.user = await this.sessions.verify(req.cookies?.[ACCESS_COOKIE]);
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (req.user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(PENDING_PW_KEY, targets)) {
      throw forbidden('Please change your password before continuing.', { code: 'MUST_CHANGE_PASSWORD' });
    }
    const roles = this.reflector.getAllAndOverride<AuthUser['role'][] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(req.user.role)) throw forbidden();
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);
