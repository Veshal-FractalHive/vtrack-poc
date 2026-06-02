import {
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import logger from '../../../config/logger.js';
import s3Client from '../../../config/s3.js';
import { AppError } from '../../../utils/AppError.js';
import {
  DEFAULT_CHUNK_SIZE,
  MAX_CHUNK_SIZE,
  MAX_PARTS,
  PRESIGNED_URL_EXPIRATION_SECONDS,
} from '../../../utils/constants/multipart-upload.js';

export interface InitiateMultipartUploadParams {
  fileKey: string;
  contentType: string;
}

export interface InitiateMultipartUploadResult {
  uploadId: string;
  fileKey: string;
}

export interface PresignedUrlForPartParams {
  fileKey: string;
  uploadId: string;
  partNumber: number;
}

export interface CompleteMultipartUploadParams {
  fileKey: string;
  uploadId: string;
  parts: Array<{ PartNumber: number; ETag: string }>;
}

/**
 * Initiate a multipart upload to S3
 */
export async function initiateMultipartUpload({
  fileKey,
  contentType,
}: InitiateMultipartUploadParams): Promise<InitiateMultipartUploadResult> {
  try {
    const command = new CreateMultipartUploadCommand({
      Bucket: process.env.AWS_S3_BUCKET_NAME!,
      Key: fileKey,
      ContentType: contentType,
    });

    const response = await s3Client.send(command);

    if (!response.UploadId) {
      throw new AppError('Failed to initiate multipart upload', 500);
    }

    logger.info(
      `✅ Initiated multipart upload: ${fileKey}, UploadId: ${response.UploadId}`
    );

    return {
      uploadId: response.UploadId,
      fileKey,
    };
  } catch (error) {
    logger.error(`Error in initiateMultipartUpload: ${error}`);
    throw error;
  }
}

/**
 * Generate a presigned URL for uploading a specific part
 */
export async function getPresignedUrlForPart({
  fileKey,
  uploadId,
  partNumber,
}: PresignedUrlForPartParams): Promise<string> {
  try {
    const command = new UploadPartCommand({
      Bucket: process.env.AWS_S3_BUCKET_NAME!,
      Key: fileKey,
      UploadId: uploadId,
      PartNumber: partNumber,
    });

    const presignedUrl = await getSignedUrl(s3Client, command, {
      expiresIn: PRESIGNED_URL_EXPIRATION_SECONDS,
    });

    logger.info(
      `✅ Generated presigned URL for part ${partNumber} of upload ${uploadId}`
    );

    return presignedUrl;
  } catch (error) {
    logger.error(`Error in getPresignedUrlForPart: ${error}`);
    throw error;
  }
}

/**
 * Complete a multipart upload
 */
export async function completeMultipartUpload({
  fileKey,
  uploadId,
  parts,
}: CompleteMultipartUploadParams): Promise<string> {
  try {
    if (!parts || parts.length === 0) {
      throw new AppError(
        'At least one part is required to complete upload',
        400
      );
    }

    // Sort parts by part number
    const sortedParts = [...parts].sort((a, b) => a.PartNumber - b.PartNumber);

    // Validate part numbers are sequential
    for (let i = 0; i < sortedParts.length; i++) {
      if (sortedParts[i].PartNumber !== i + 1) {
        throw new AppError(
          'Part numbers must be sequential starting from 1',
          400
        );
      }
    }

    const command = new CompleteMultipartUploadCommand({
      Bucket: process.env.AWS_S3_BUCKET_NAME!,
      Key: fileKey,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: sortedParts,
      },
    });

    const response = await s3Client.send(command);

    if (!response.Location) {
      throw new AppError('Failed to complete multipart upload', 500);
    }

    const publicUrl = `https://${process.env.AWS_S3_BUCKET_NAME}.s3.${process.env.AWS_S3_REGION}.amazonaws.com/${fileKey}`;

    logger.info(
      `✅ Completed multipart upload: ${fileKey}, UploadId: ${uploadId}`
    );

    return publicUrl;
  } catch (error) {
    logger.error(`Error in completeMultipartUpload: ${error}`);
    throw error;
  }
}

/**
 * Abort a multipart upload
 */
export async function abortMultipartUpload(
  fileKey: string,
  uploadId: string
): Promise<void> {
  try {
    const command = new AbortMultipartUploadCommand({
      Bucket: process.env.AWS_S3_BUCKET_NAME!,
      Key: fileKey,
      UploadId: uploadId,
    });

    await s3Client.send(command);

    logger.info(
      `✅ Aborted multipart upload: ${fileKey}, UploadId: ${uploadId}`
    );
  } catch (error) {
    logger.error(`Error in abortMultipartUpload: ${error}`);
    throw error;
  }
}

/**
 * Calculate the number of parts needed for a file
 */
export function calculateTotalParts(
  fileSize: number,
  chunkSize: number = DEFAULT_CHUNK_SIZE
): number {
  return Math.ceil(fileSize / chunkSize);
}

/**
 * Calculate chunk size based on file size (ensures we don't exceed max parts)
 */
export function calculateChunkSize(fileSize: number): number {
  const minChunkSize = DEFAULT_CHUNK_SIZE;
  const maxChunkSize = MAX_CHUNK_SIZE;

  // Start with default chunk size
  let chunkSize = minChunkSize;

  // If file is too large, increase chunk size to stay under max parts
  const partsWithDefaultSize = Math.ceil(fileSize / chunkSize);
  if (partsWithDefaultSize > MAX_PARTS) {
    chunkSize = Math.ceil(fileSize / MAX_PARTS);
    // Round up to nearest MB for cleaner chunk sizes
    chunkSize = Math.ceil(chunkSize / (1024 * 1024)) * (1024 * 1024);
  }

  // Ensure chunk size is within bounds
  chunkSize = Math.max(minChunkSize, Math.min(chunkSize, maxChunkSize));

  return chunkSize;
}

/**
 * Generate a presigned URL for single PUT upload (for small files)
 */
export async function getPresignedUrlForSingleUpload(
  fileKey: string,
  contentType: string
): Promise<string> {
  try {
    const command = new PutObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET_NAME!,
      Key: fileKey,
      ContentType: contentType,
    });

    const presignedUrl = await getSignedUrl(s3Client, command, {
      expiresIn: PRESIGNED_URL_EXPIRATION_SECONDS,
    });

    logger.info(`✅ Generated presigned URL for single upload: ${fileKey}`);

    return presignedUrl;
  } catch (error) {
    logger.error(`Error in getPresignedUrlForSingleUpload: ${error}`);
    throw error;
  }
}
