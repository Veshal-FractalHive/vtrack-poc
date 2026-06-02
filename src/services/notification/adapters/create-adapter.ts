import type { IEmailAdapter } from '../types.js';
import { EmailAdapterType } from './types.js';
import type { EmailAdapterConfig } from './types.js';
import { SmtpAdapter } from './smtp-adapter.js';
import { SesAdapter } from './ses-adapter.js';

/**
 * Factory for creating the configured email adapter.
 * Swap SMTP for SendGrid/SES by changing config and adding a case here.
 */
export function createEmailAdapter(config: EmailAdapterConfig): IEmailAdapter {
  switch (config.type) {
    case EmailAdapterType.SMTP:
      return new SmtpAdapter(config.smtp);
    case EmailAdapterType.SES:
      return new SesAdapter(config.ses);
    default:
      throw new Error(
        `Unsupported email adapter type: ${(config as { type: string }).type}`
      );
  }
}
