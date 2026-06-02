import {
  EmailTemplate,
  EmailTemplateStatus,
} from '../../../models/db/email-template-model.js';
import type { EmailTemplateDefinition } from '../../notification/types.js';

/**
 * Fetches an ACTIVE email template by template_key for use in sendNotification.
 * @throws if no active template found for the key
 */
export async function getEmailTemplateByKey(
  templateKey: string
): Promise<EmailTemplateDefinition> {
  const doc = await EmailTemplate.findOne({
    template_key: templateKey,
    status: EmailTemplateStatus.ACTIVE,
  }).lean();

  if (!doc) {
    throw new Error(
      `No active email template found for template_key: "${templateKey}"`
    );
  }

  return {
    subject: doc.subject,
    html: doc.body_html,
  };
}
