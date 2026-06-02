import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import type { IEmailAdapter, PreparedMail } from '../types.js';
import type { SesAdapterConfig } from './types.js';
import logger from '../../../config/logger.js';

export class SesAdapter implements IEmailAdapter {
  private client: SESClient;
  private defaultFrom: string;

  constructor(config: SesAdapterConfig) {
    this.client = new SESClient({
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    this.defaultFrom = config.defaultFrom;
  }

  async send(mail: PreparedMail): Promise<void> {
    const from = mail.from ?? this.defaultFrom;

    const command = new SendEmailCommand({
      Source: from,
      Destination: {
        ToAddresses: mail.to,
        CcAddresses: mail.cc,
        BccAddresses: mail.bcc,
      },
      ReplyToAddresses: mail.replyTo ? [mail.replyTo] : undefined,
      Message: {
        Subject: {
          Data: mail.subject,
          Charset: 'UTF-8',
        },
        Body: {
          Html: {
            Data: mail.html,
            Charset: 'UTF-8',
          },
          ...(mail.text
            ? {
                Text: {
                  Data: mail.text,
                  Charset: 'UTF-8',
                },
              }
            : {}),
        },
      },
    });

    try {
      await this.client.send(command);
      logger.info(
        `SES email sent to ${mail.to.join(', ')} (subject: ${mail.subject})`
      );
    } catch (error) {
      logger.error('SES send failed', {
        to: mail.to,
        subject: mail.subject,
        error,
      });
      throw error;
    }
  }
}
