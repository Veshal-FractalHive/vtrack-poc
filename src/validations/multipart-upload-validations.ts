import { z } from 'zod';
import {
  MAX_FILE_SIZE,
  MAX_PARTS,
} from '../utils/constants/multipart-upload.js';

export const initiateUploadSchema = z.object({
  fileName: z
    .string()
    .min(1, 'File name is required')
    .max(255, 'File name is too long'),
  fileSize: z
    .number()
    .positive('File size must be positive')
    .max(MAX_FILE_SIZE, `File size exceeds maximum of ${MAX_FILE_SIZE} bytes`),
  contentType: z
    .string()
    .min(1, 'Content type is required')
    .regex(
      /^[a-zA-Z0-9][a-zA-Z0-9!#$&\-^_.]*\/[a-zA-Z0-9][a-zA-Z0-9!#$&\-^_.]*$/,
      'Invalid content type format'
    ),
  folder: z.string().max(255, 'Folder path is too long').optional(),
});

export const partETagSchema = z.object({
  partNumber: z
    .number()
    .int('Part number must be an integer')
    .min(1, 'Part number must be at least 1')
    .max(MAX_PARTS, `Part number cannot exceed ${MAX_PARTS}`),
  etag: z
    .string()
    .min(1, 'ETag is required')
    .regex(/^"[^"]+"$/, 'ETag must be a quoted string'),
});

export const completeUploadSchema = z.object({
  parts: z
    .array(partETagSchema)
    .min(1, 'At least one part is required')
    .max(MAX_PARTS, `Cannot exceed ${MAX_PARTS} parts`)
    .optional(), // Optional for single uploads
});

export const presignedUrlParamsSchema = z.object({
  uploadId: z.string().min(1, 'Upload ID is required'),
  partNumber: z
    .number()
    .int('Part number must be an integer')
    .min(1, 'Part number must be at least 1')
    .max(MAX_PARTS, `Part number cannot exceed ${MAX_PARTS}`),
});

export const uploadIdParamsSchema = z.object({
  uploadId: z.string().min(1, 'Upload ID is required'),
});
