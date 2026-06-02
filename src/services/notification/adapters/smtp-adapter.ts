import dns from 'node:dns';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { IEmailAdapter, PreparedMail } from '../types.js';
import type { SmtpAdapterConfig } from './types.js';
import logger from '../../../config/logger.js';

// Prefer IPv4 to avoid EHOSTUNREACH when IPv6 is unreachable (e.g. Gmail SMTP)
dns.setDefaultResultOrder('ipv4first');

/**
 * Email adapter that sends mail via SMTP (e.g. Gmail, SendGrid SMTP, custom server).
 */
export class SmtpAdapter implements IEmailAdapter {
  private transport: Transporter;
  private defaultFrom: string;

  constructor(config: SmtpAdapterConfig) {
    this.defaultFrom = config.defaultFrom;
    this.transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.password,
      },
    });
  }

  async send(mail: PreparedMail): Promise<void> {
    const from = mail.from ?? this.defaultFrom;
    const to = mail.to.length ? mail.to.join(', ') : '';
    const cc = mail.cc?.length ? mail.cc.join(', ') : undefined;
    const bcc = mail.bcc?.length ? mail.bcc.join(', ') : undefined;

    try {
      await this.transport.sendMail({
        from,
        to,
        cc,
        bcc,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        replyTo: mail.replyTo,
      });
      logger.info(`Email sent to ${to} (subject: ${mail.subject})`);
    } catch (error) {
      logger.error('SMTP send failed', { to, subject: mail.subject, error });
      throw error;
    }
  }
}
