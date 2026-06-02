export const UPLOAD_STATUS = {
  INITIATED: 'initiated',
  IN_PROGRESS: 'in-progress',
  COMPLETED: 'completed',
  ABORTED: 'aborted',
  EXPIRED: 'expired',
} as const;

export type UploadStatus = (typeof UPLOAD_STATUS)[keyof typeof UPLOAD_STATUS];

export const DEFAULT_CHUNK_SIZE = 1 * 1024 * 1024; // 1MB in bytes

export const MAX_CHUNK_SIZE = 500 * 1024 * 1024; // 500MB in bytes

export const MIN_FILE_SIZE_FOR_MULTIPART = 2 * 1024 * 1024 * 1024; // 2GB in bytes

export const SESSION_EXPIRATION_HOURS = 24;

export const PRESIGNED_URL_EXPIRATION_SECONDS = 3600;

export const MAX_PARTS = 10000;

export const MAX_FILE_SIZE = 1 * 1024 * 1024 * 1024; // 1GB in bytes
