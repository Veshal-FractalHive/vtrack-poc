/**
 * Known email template keys. Must match template_key in DB (email_template collection).
 * Use these when calling sendNotification to avoid typos.
 */
export const EmailTemplateKey = {
  QUIZ_APPROVAL_REQUEST: 'QUIZ_APPROVAL_REQUEST',
  QUIZ_PUBLISHED_ADMIN: 'QUIZ_PUBLISHED_ADMIN',
} as const;

export type EmailTemplateKeyType =
  (typeof EmailTemplateKey)[keyof typeof EmailTemplateKey];
