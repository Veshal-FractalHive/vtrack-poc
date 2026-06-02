import { createEmailAdapter } from './adapters/create-adapter.js';
import { EmailAdapterType } from './adapters/types.js';
import {
  getEmailConfigFromEnv,
  requireEmailConfig,
} from '../../config/email.js';
import { getEmailTemplateByKey } from '../db/email-template/email-template-service.js';
import { NotificationService } from './notification-service.js';

export type {
  SendNotificationParams,
  IEmailAdapter,
  PreparedMail,
} from './types.js';
export { EmailTemplateKey } from './constants.js';
export { NotificationService };

/**
 * Creates a NotificationService using the configured email adapter (from env) and DB template loader.
 * Use this when email is optional: returns null if SMTP is not configured.
 */
export function createNotificationServiceOptional(): NotificationService | null {
  const config = getEmailConfigFromEnv();
  if (!config) return null;
  const adapter = config.ses
    ? createEmailAdapter({
        type: EmailAdapterType.SES,
        ses: config.ses,
      })
    : createEmailAdapter({
        type: EmailAdapterType.SMTP,
        smtp: config.smtp!,
      });
  return new NotificationService(adapter, getEmailTemplateByKey);
}

/**
 * Creates a NotificationService using the configured email adapter (from env) and DB template loader.
 * Throws if SMTP is not configured. Use when your app requires email.
 */
export function createNotificationService(): NotificationService {
  const config = requireEmailConfig();
  const adapter = config.ses
    ? createEmailAdapter({
        type: EmailAdapterType.SES,
        ses: config.ses,
      })
    : createEmailAdapter({
        type: EmailAdapterType.SMTP,
        smtp: config.smtp!,
      });
  return new NotificationService(adapter, getEmailTemplateByKey);
}

/**
 * Singleton instance. Lazy-initialized from env when first used.
 * Use notificationService.sendNotification(...) after ensuring email is configured.
 */
let _instance: NotificationService | null = null;

/**
 * Returns the shared notification service. Throws if email env is not configured.
 */
export function getNotificationService(): NotificationService {
  if (!_instance) {
    _instance = createNotificationService();
  }
  return _instance;
}

/**
 * Resets the singleton (useful for tests).
 */
export function resetNotificationService(): void {
  _instance = null;
}
