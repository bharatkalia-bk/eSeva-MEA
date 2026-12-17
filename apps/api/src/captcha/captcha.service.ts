import { Controller, Global, Injectable, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import svgCaptcha from 'svg-captcha';
import { config } from '../config.js';
import { badRequest } from '../common/http.js';
import { sha256 } from '../common/crypto.js';
import { PrismaService } from '../prisma.service.js';

/** Characters that are easy to tell apart, also when read aloud by the audio captcha. */
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Server-generated SVG captcha (PRD §3): stored hashed, 5-minute expiry, single use
 * [BR-A1-09..11, BR-C2-05]. The plain answer is also returned spaced out for the
 * audio alternative, which the browser reads with the Web Speech API.
 */
@Injectable()
export class CaptchaService {
  constructor(private readonly prisma: PrismaService) {}

  async create() {
    const c = svgCaptcha.create({ size: 5, charPreset: CHARS, noise: 2, color: false, background: '#ffffff', width: 160, height: 56, fontSize: 52 });
    const row = await this.prisma.captcha.create({
      data: {
        answerHash: sha256(c.text.toUpperCase()),
        // Kept only so the audio alternative can be served on request, then cleared with the row
        audioText: c.text,
        expiresAt: new Date(Date.now() + config.captchaMinutes * 60_000),
      },
    });
    // Housekeeping: drop expired captchas now and then
    if (Math.random() < 0.05) await this.prisma.captcha.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return { captchaId: row.id, svg: c.data };
  }

  /**
   * Audio alternative (WCAG): characters to be spoken by the browser. Served once per captcha
   * and rate limited. ⚠ A text-based audio captcha is weaker than the image; replace with a
   * server-generated audio clip or NIC's captcha service before production (DECISIONS.md D18).
   */
  async audio(captchaId: string) {
    const row = await this.prisma.captcha.findUnique({ where: { id: captchaId } });
    if (!row || row.used || row.expiresAt < new Date() || !row.audioText) throw badRequest('This captcha has expired. Get a new one.');
    await this.prisma.captcha.update({ where: { id: row.id }, data: { audioText: null } });
    return { characters: row.audioText.split('') };
  }

  /** Consumes the captcha (even when wrong) so each image can be tried only once. */
  async verify(captchaId: string, answer: string) {
    if (config.captchaTestBypass && answer === config.captchaTestBypass) return;
    const row = await this.prisma.captcha.findUnique({ where: { id: captchaId } });
    if (row) await this.prisma.captcha.update({ where: { id: row.id }, data: { used: true } });
    const ok = row && !row.used && row.expiresAt > new Date() && row.answerHash === sha256(answer.trim().toUpperCase());
    if (!ok) throw badRequest('The captcha was not correct or has expired. Try the new one.', { captchaAnswer: 'The characters did not match. Try the new image.' });
  }
}

@Controller('auth')
export class CaptchaController {
  constructor(private readonly captcha: CaptchaService) {}

  /** POST /api/v1/auth/captcha */
  @Post('captcha')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  create() {
    return this.captcha.create();
  }

  /** POST /api/v1/auth/captcha/:id/audio */
  @Post('captcha/:id/audio')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  audio(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.captcha.audio(id);
  }
}

@Global()
@Module({ providers: [CaptchaService], controllers: [CaptchaController], exports: [CaptchaService] })
export class CaptchaModule {}
