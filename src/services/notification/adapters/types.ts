/**
 * Supported email adapter types. Add new values when you add new adapters.
 */
export enum EmailAdapterType {
  SMTP = 'smtp',
  SES = 'ses',
}

export interface SmtpAdapterConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  defaultFrom: string;
}

export interface SesAdapterConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  defaultFrom: string;
}

/**
 * Union of adapter-specific configs. Extend when adding new adapters.
 */
export type EmailAdapterConfig =
  | {
      type: EmailAdapterType.SMTP;
      smtp: SmtpAdapterConfig;
    }
  | {
      type: EmailAdapterType.SES;
      ses: SesAdapterConfig;
    };
