import { Global, Injectable, Logger, Module } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';
import { PrismaService } from '../prisma.service.js';

export type MailVars = Partial<Record<'name' | 'applicationNo' | 'service' | 'mission' | 'status' | 'remarks' | 'link' | 'code' | 'when' | 'verifyUrl', string>>;
export type MailAttachment = { filename: string; content: Buffer; contentType?: string };

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (tpl: string, vars: MailVars, encode = false) =>
  tpl.replace(/\{\{(\w+)\}\}/g, (_, k: keyof MailVars) => {
    const v = vars[k] ?? '';
    return encode ? escapeHtml(v) : v;
  });

/**
 * Emails from DB templates (PRD §9.5) with placeholders. Every send is logged in EmailLog
 * and retried up to 3 times [BR-C1-01, BR-C1-02]. In "outbox" mode nothing leaves the server.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger('Mail');
  private transport?: Transporter;

  constructor(private readonly prisma: PrismaService) {}

  private getTransport() {
    this.transport ??= nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
    return this.transport;
  }

  /** Renders the template for `event` and sends it. Never throws: mail problems must not break the user's action. */
  async send(event: string, to: string, vars: MailVars, opts: { applicationId?: string; attachments?: MailAttachment[] } = {}) {
    const tpl = await this.prisma.emailTemplate.findUnique({ where: { event } });
    if (!tpl) {
      this.log.error(`No email template for ${event}`);
      return;
    }
    const subject = fill(tpl.subject, vars);
    const text = fill(tpl.text, vars);
    const html = this.layout(subject, fill(tpl.html, vars, true));
    const entry = await this.prisma.emailLog.create({
      data: { to, template: tpl.event, event, subject, body: text, applicationId: opts.applicationId ?? null },
    });

    if (config.mailTransport !== 'smtp') {
      await this.prisma.emailLog.update({ where: { id: entry.id }, data: { status: 'SENT', attempts: 1, sentAt: new Date(), lastError: 'outbox only' } });
      return;
    }

    let lastError = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await this.getTransport().sendMail({ from: config.smtp.from, to, subject, text, html, attachments: opts.attachments });
        await this.prisma.emailLog.update({ where: { id: entry.id }, data: { status: 'SENT', attempts: attempt, sentAt: new Date() } });
        return;
      } catch (err) {
        lastError = (err as Error).message;
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
    this.log.error(`Email ${event} to ${to} failed: ${lastError}`);
    await this.prisma.emailLog.update({ where: { id: entry.id }, data: { status: 'FAILED', attempts: 3, lastError } });
  }

  /** Plain, accessible HTML with the MEA logo header and the standard footer. */
  private layout(title: string, body: string) {
    const logo = `${config.appBaseUrl}/mea-logo.png`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#F9FAFD;font-family:'Noto Sans',Arial,sans-serif;color:#150202;font-size:15px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #EBEAEA;border-radius:12px">
<tr><td style="padding:16px 24px;border-bottom:4px solid #BFCDEF"><img src="${logo}" alt="State Emblem of India – Ministry of External Affairs, Government of India" height="48" style="display:block"></td></tr>
<tr><td style="padding:20px 24px">${body}</td></tr>
</table></td></tr></table></body></html>`;
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
