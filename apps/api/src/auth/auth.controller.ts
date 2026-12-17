import { Body, Controller, Get, HttpCode, Module, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import type { Request, Response } from 'express';
import {
  activateSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendActivationSchema,
  resetPasswordSchema,
} from '@eseva/shared';
import { Client, ZodPipe, type ClientInfo } from '../common/http.js';
import { AllowPendingPasswordChange, AuthGuard, CurrentUser } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { ACCESS_COOKIE, REFRESH_COOKIE, SessionService, type AuthUser } from './session.service.js';

/** Auth endpoints are limited to 10 requests per minute per IP (PRD §12). */
const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  /** Issues the CSRF cookie (done by middleware); the web app calls this once at start-up. */
  @Get('csrf')
  csrf() {
    return { ok: true };
  }

  @Post('register')
  @Throttle(AUTH_LIMIT)
  register(@Body(new ZodPipe(registerSchema)) body: ReturnType<typeof registerSchema.parse>, @Client() client: ClientInfo) {
    return this.auth.register(body, client);
  }

  @Post('activate')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  activate(@Body(new ZodPipe(activateSchema)) body: ReturnType<typeof activateSchema.parse>, @Client() client: ClientInfo) {
    return this.auth.activate(body, client);
  }

  @Post('resend-activation')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  resend(@Body(new ZodPipe(resendActivationSchema)) body: ReturnType<typeof resendActivationSchema.parse>) {
    return this.auth.resendActivation(body);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  login(@Body(new ZodPipe(loginSchema)) body: ReturnType<typeof loginSchema.parse>, @Res({ passthrough: true }) res: Response, @Client() client: ClientInfo) {
    return this.auth.login(res, body, client);
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      await this.sessions.refresh(res, req.cookies?.[REFRESH_COOKIE]);
      return { ok: true };
    } catch (e) {
      this.sessions.clearCookies(res);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Client() client: ClientInfo) {
    let user: AuthUser | undefined;
    try {
      user = await this.sessions.verify(req.cookies?.[ACCESS_COOKIE]);
    } catch {
      // Expired access token: fall back to the refresh cookie's session id
      const sid = String(req.cookies?.[REFRESH_COOKIE] ?? '').split('.')[0];
      if (sid) await this.sessions.revoke(sid).catch(() => undefined);
    }
    return this.auth.logout(res, user, client);
  }

  @Post('forgot-password')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  forgot(@Body(new ZodPipe(forgotPasswordSchema)) body: ReturnType<typeof forgotPasswordSchema.parse>, @Client() client: ClientInfo) {
    return this.auth.forgotPassword(body, client);
  }

  @Post('reset-password')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  reset(@Body(new ZodPipe(resetPasswordSchema)) body: ReturnType<typeof resetPasswordSchema.parse>, @Client() client: ClientInfo) {
    return this.auth.resetPassword(body, client);
  }

  @Post('change-password')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  @UseGuards(AuthGuard)
  @AllowPendingPasswordChange()
  change(
    @Body(new ZodPipe(changePasswordSchema)) body: ReturnType<typeof changePasswordSchema.parse>,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
    @Client() client: ClientInfo,
  ) {
    return this.auth.changePassword(res, user, body, client);
  }
}

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @AllowPendingPasswordChange()
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @Get('login-history')
  history(@CurrentUser() user: AuthUser) {
    return this.auth.loginHistory(user);
  }
}

@Module({
  controllers: [AuthController, MeController],
  providers: [AuthService, SessionService, AuthGuard],
  exports: [SessionService, AuthGuard],
})
export class AuthModule {}
