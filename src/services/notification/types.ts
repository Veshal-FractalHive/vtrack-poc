/**
 * Prepared email payload passed to an adapter (SMTP, SendGrid, etc.)
 */
export interface PreparedMail {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
}

/**
 * Contract for email delivery. Implementations (SMTP, SendGrid, SES, etc.)
 * can be swapped without changing callers.
 */
export interface IEmailAdapter {
  send(mail: PreparedMail): Promise<void>;
}

/**
 * Parameters for sending a templated notification.
 */
export interface SendNotificationParams {
  /** Template key from DB (e.g. 'QUIZ_APPROVAL_REQUEST', 'QUIZ_PUBLISHED_ADMIN') */
  templateKey: string;
  /** Variables to interpolate into the template (e.g. {{quiz_name}}, {{teacher_name}}) */
  variables: Record<string, string | number | undefined>;
  /** Primary recipient(s) – single email or array for multiple recipients */
  to: string | string[];
  /** Carbon copy recipient(s) */
  cc?: string[];
  /** Blind carbon copy recipient(s) */
  bcc?: string[];
  /** Optional override for From address */
  from?: string;
  /** Optional reply-to */
  replyTo?: string;
}

/**
 * Template content resolved from DB (subject + body_html for Handlebars).
 */
export interface EmailTemplateDefinition {
  subject: string;
  html: string;
}
