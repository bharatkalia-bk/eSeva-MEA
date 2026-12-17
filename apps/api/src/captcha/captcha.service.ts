import { Controller, Global, Injectable, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import { createRequire } from 'node:module';
import svgCaptcha from 'svg-captcha';
import { mathQuestion, normaliseAnswer } from './math.js';
import { config } from '../config.js';
import { badRequest } from '../common/http.js';
import { sha256 } from '../common/crypto.js';
import { PrismaService } from '../prisma.service.js';

/**
 * Captcha font: Noto Sans Bold (the portal's font, OFL licence). The default svg-captcha font
 * has no ×, ÷ or − glyphs. Resolved from node_modules; vercel.json ships the file with the function.
 */
const require = createRequire(import.meta.url);
svgCaptcha.loadFont(require.resolve('@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff'));

/** svg-captcha's module is itself a function drawing given text; its type definitions omit that. */
const drawText = svgCaptcha as unknown as (text: string, options: svgCaptcha.ConfigObject) => string;

/** Dark key-blue characters on white: high contrast for low-vision users (WCAG 1.4.3). */
const darken = (svg: string) => svg.replace(/fill="#[0-9a-fA-F]{3,6}"/g, 'fill="#162F6A"');

/**
 * Server-generated SVG arithmetic captcha "a op b = ?" (PRD §3, client request D28): answer stored
 * hashed, 5-minute expiry, single use [BR-A1-09..11, BR-C2-05].
 */
@Injectable()
export class CaptchaService {
  constructor(private readonly prisma: PrismaService) {}

  async create() {
    const q = mathQuestion();
    const svg = darken(drawText(q.text, { noise: 2, width: 240, height: 64, fontSize: 46 }));
    const row = await this.prisma.captcha.create({
      data: {
        answerHash: sha256(String(q.answer)),
        // Kept only so the audio alternative can be served once on request
        audioText: q.spoken,
        expiresAt: new Date(Date.now() + config.captchaMinutes * 60_000),
      },
    });
    // Housekeeping: drop expired captchas now and then
    if (Math.random() < 0.05) await this.prisma.captcha.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return { captchaId: row.id, svg };
  }

  /**
   * Audio alternative (WCAG): the sum in words ("7 times 3"), spoken by the browser. Served once
   * per captcha and rate limited. ⚠ Replace with server-generated audio or NIC's captcha service
   * before production (DECISIONS.md D18).
   */
  async audio(captchaId: string) {
    const row = await this.prisma.captcha.findUnique({ where: { id: captchaId } });
    if (!row || row.used || row.expiresAt < new Date() || !row.audioText) throw badRequest('This captcha has expired. Get a new one.');
    await this.prisma.captcha.update({ where: { id: row.id }, data: { audioText: null } });
    return { text: `What is ${row.audioText}?` };
  }

  /** Consumes the captcha (even when wrong) so each sum can be tried only once. */
  async verify(captchaId: string, answer: string) {
    if (config.captchaTestBypass && answer === config.captchaTestBypass) return;
    const row = await this.prisma.captcha.findUnique({ where: { id: captchaId } });
    if (row) await this.prisma.captcha.update({ where: { id: row.id }, data: { used: true } });
    const given = normaliseAnswer(answer);
    const ok = row && !row.used && row.expiresAt > new Date() && given !== null && row.answerHash === sha256(given);
    if (!ok) throw badRequest('The answer to the sum was not correct or it has expired. Try the new one.', { captchaAnswer: 'That answer is not correct. Solve the new sum shown.' });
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
