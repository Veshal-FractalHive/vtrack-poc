/**
 * Email (SMTP) configuration from environment.
 * These variables are optional at app startup; they are required when sending email.
 */
export interface EmailConfig {
  smtp?: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    defaultFrom: string;
  };
  ses?: {
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    defaultFrom: string;
  };
}

const SMTP_PORT = 587;

/**
 * Reads SMTP config from env. Returns null if email is not configured.
 */
export function getEmailConfigFromEnv(): EmailConfig | null {
  // Prefer SES if fully configured
  const sesRegion = process.env.AWS_SES_REGION;
  const sesAccessKeyId = process.env.AWS_SES_ACCESS_KEY_ID;
  const sesSecretAccessKey = process.env.AWS_SES_SECRET_ACCESS_KEY;
  const defaultFromEnv = process.env.SMTP_FROM;

  if (!defaultFromEnv) {
    throw new Error('SMTP_FROM is required');
  }

  if (sesRegion && sesAccessKeyId && sesSecretAccessKey) {
    return {
      ses: {
        region: sesRegion,
        accessKeyId: sesAccessKeyId,
        secretAccessKey: sesSecretAccessKey,
        defaultFrom: defaultFromEnv,
      },
    };
  }

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_FROM;
  const password = process.env.SMTP_PASSWORD;
  const defaultFrom = defaultFromEnv;

  if (!host || !user || !password) {
    return null;
  }

  const port = process.env.SMTP_PORT
    ? Number(process.env.SMTP_PORT)
    : SMTP_PORT;
  // Port 587 uses STARTTLS (secure: false); port 465 uses implicit TLS (secure: true).
  // Explicit SMTP_SECURE overrides; otherwise derive from port.
  const secure =
    process.env.SMTP_SECURE === 'true'
      ? true
      : process.env.SMTP_SECURE === 'false'
        ? false
        : port === 465;

  return {
    smtp: {
      host,
      port,
      secure,
      user,
      password,
      defaultFrom,
    },
  };
}

/**
 * Returns email config or throws with a clear message. Use when the app must have email.
 */
export function requireEmailConfig(): EmailConfig {
  const config = getEmailConfigFromEnv();
  if (!config) {
    throw new Error(
      'Email is not configured. Set SMTP_HOST, SMTP_FROM, SMTP_PASSWORD, and SMTP_FROM.'
    );
  }
  return config;
}
