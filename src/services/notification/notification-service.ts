import Handlebars from 'handlebars';
import type {
  IEmailAdapter,
  PreparedMail,
  SendNotificationParams,
} from './types.js';
import type { EmailTemplateDefinition } from './types.js';
import logger from '../../config/logger.js';

/**
 * Renders a Handlebars template string with the given variables.
 * Coerces values to strings for safe interpolation.
 */
function renderTemplate(
  source: string,
  variables: Record<string, string | number | undefined>
): string {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(variables)) {
    normalized[key] =
      value === undefined || value === null ? '' : String(value);
  }
  const template = Handlebars.compile(source, { noEscape: true });
  return template(normalized);
}

function ensureStringArray(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export type GetEmailTemplateByKey = (
  templateKey: string
) => Promise<EmailTemplateDefinition>;

/**
 * Notification service: resolves templates from DB, wires variables, and sends via the configured adapter.
 */
export class NotificationService {
  constructor(
    private readonly adapter: IEmailAdapter,
    private readonly getTemplateByKey: GetEmailTemplateByKey
  ) {}

  /**
   * Sends an email using the template identified by templateKey (from DB), with the given variables.
   *
   * @param params.templateKey - Template key from DB (e.g. EmailTemplateKey.QUIZ_APPROVAL_REQUEST)
   * @param params.variables - Key-value map for template placeholders (e.g. {{quiz_name}})
   * @param params.to - Recipient email(s) – array so multiple recipients are supported
   * @param params.cc - Optional CC recipient(s)
   * @param params.bcc - Optional BCC recipient(s)
   * @param params.from - Optional From override
   * @param params.replyTo - Optional Reply-To
   */
  async sendNotification(params: SendNotificationParams): Promise<void> {
    const { templateKey, variables, from, replyTo } = params;
    const to = ensureStringArray(params.to);
    const cc = ensureStringArray(params.cc);
    const bcc = ensureStringArray(params.bcc);

    if (to.length === 0) {
      throw new Error(
        'sendNotification requires at least one recipient in "to"'
      );
    }

    const template = await this.getTemplateByKey(templateKey);
    const subject = renderTemplate(template.subject, variables);
    const html = renderTemplate(template.html, variables);

    const mail: PreparedMail = {
      to,
      subject,
      html,
      from,
      replyTo,
      ...(cc.length > 0 && { cc }),
      ...(bcc.length > 0 && { bcc }),
    };

    logger.debug('Sending notification', {
      templateKey,
      to,
      cc: cc.length,
      bcc: bcc.length,
    });
    await this.adapter.send(mail);
  }
}
