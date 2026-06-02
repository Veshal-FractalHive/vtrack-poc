import { Request, Response } from 'express';
import moment from 'moment';
import { nanoid } from 'nanoid';
import logger from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import * as multipartUploadService from '../services/db/multipart-upload/multipart-upload-service.js';
import * as s3MultipartService from '../services/external/s3/multipart-upload.js';
import {
  initiateUploadSchema,
  completeUploadSchema,
  presignedUrlParamsSchema,
  uploadIdParamsSchema,
} from '../validations/multipart-upload-validations.js';
import {
  UPLOAD_STATUS,
  SESSION_EXPIRATION_HOURS,
  PRESIGNED_URL_EXPIRATION_SECONDS,
  MIN_FILE_SIZE_FOR_MULTIPART,
} from '../utils/constants/multipart-upload.js';
import { generateFileName } from '../utils/helpers/generate-file-name.js';
import { asyncHandler } from '../utils/async-handler.js';
import { checkSessionExpiration } from '../utils/multipart-upload-helpers.js';

/**
 * Initiate a new multipart upload session or single upload
 */
export const initiateUpload = asyncHandler(
  async (req: Request, res: Response) => {
    const requestData = initiateUploadSchema.parse(req.body);

    // Generate file key
    const fileExtension = requestData.fileName.split('.').pop() || 'bin';
    const folder = requestData.folder || 'quiz-resources';
    const fileKey = await generateFileName(fileExtension, folder);

    // Generate unique upload ID for our system
    const uploadId = nanoid();

    // Calculate expiration time
    const expiresAt = moment().add(SESSION_EXPIRATION_HOURS, 'hours').toDate();

    // Create user info
    const userInfo = req.user
      ? {
          name: req.user.name || '',
          email: req.user.email || '',
          createdBy: req.user.etherId || '',
          updatedBy: req.user.etherId || '',
        }
      : null;

    // Check if file is small enough for single upload
    const isSingleUpload = requestData.fileSize < MIN_FILE_SIZE_FOR_MULTIPART;

    if (isSingleUpload) {
      // For small files, use single PUT upload
      const presignedUrl =
        await s3MultipartService.getPresignedUrlForSingleUpload(
          fileKey,
          requestData.contentType
        );

      // Create upload session with single upload flag
      await multipartUploadService.createUploadSession({
        uploadId,
        fileKey,
        fileName: requestData.fileName,
        fileSize: requestData.fileSize,
        contentType: requestData.contentType,
        s3UploadId: null, // No S3 multipart upload ID for single uploads
        totalParts: 1,
        chunkSize: requestData.fileSize,
        expiresAt,
        userInfo,
      });

      logger.info(`✅ Created single upload session: ${uploadId}`);

      res.status(201).json({
        success: true,
        message: 'Single upload initiated successfully',
        data: {
          uploadId,
          fileKey,
          totalParts: 1,
          chunkSize: requestData.fileSize,
          expiresAt,
          presignedUrl, // Return presigned URL immediately for single uploads
          isSingleUpload: true,
        },
      });
    } else {
      // For large files, use multipart upload
      // Calculate chunk size and total parts
      const chunkSize = s3MultipartService.calculateChunkSize(
        requestData.fileSize
      );
      const totalParts = s3MultipartService.calculateTotalParts(
        requestData.fileSize,
        chunkSize
      );

      // Initiate multipart upload in S3
      const { uploadId: s3UploadId } =
        await s3MultipartService.initiateMultipartUpload({
          fileKey,
          contentType: requestData.contentType,
        });

      // Create upload session in database
      await multipartUploadService.createUploadSession({
        uploadId,
        fileKey,
        fileName: requestData.fileName,
        fileSize: requestData.fileSize,
        contentType: requestData.contentType,
        s3UploadId,
        totalParts,
        chunkSize,
        expiresAt,
        userInfo,
      });

      logger.info(`✅ Created multipart upload session: ${uploadId}`);

      res.status(201).json({
        success: true,
        message: 'Multipart upload initiated successfully',
        data: {
          uploadId,
          fileKey,
          totalParts,
          chunkSize,
          expiresAt,
          isSingleUpload: false,
        },
      });
    }
  },
  'multipart-upload-controller.initiateUpload'
);

/**
 * Get presigned URL for uploading a specific part
 */
export const getPresignedUrl = asyncHandler(
  async (req: Request, res: Response) => {
    const { uploadId, partNumber } = presignedUrlParamsSchema.parse({
      uploadId: req.params.uploadId,
      partNumber: Number(req.params.partNumber),
    });

    // Get upload session
    const session =
      await multipartUploadService.getUploadSessionByUploadId(uploadId);

    // Check if session is expired
    await checkSessionExpiration(session, uploadId);

    // Check if this is a single upload
    if (!session.s3UploadId) {
      throw new AppError(
        'Single uploads do not require part presigned URLs. Use the presigned URL from the initiate response.',
        400
      );
    }

    // Check if session is already completed or aborted
    if (
      session.status === UPLOAD_STATUS.COMPLETED ||
      session.status === UPLOAD_STATUS.ABORTED ||
      session.status === UPLOAD_STATUS.EXPIRED
    ) {
      throw new AppError(
        `Upload session is ${session.status} and cannot be used`,
        400
      );
    }

    // Validate part number
    if (partNumber < 1 || partNumber > session.totalParts) {
      throw new AppError(
        `Part number must be between 1 and ${session.totalParts}`,
        400
      );
    }

    // Generate presigned URL
    const presignedUrl = await s3MultipartService.getPresignedUrlForPart({
      fileKey: session.fileKey,
      uploadId: session.s3UploadId,
      partNumber,
    });

    logger.info(
      `✅ Generated presigned URL for part ${partNumber} of upload ${uploadId}`
    );

    res.status(200).json({
      success: true,
      message: 'Presigned URL generated successfully',
      data: {
        presignedUrl,
        partNumber,
        expiresIn: PRESIGNED_URL_EXPIRATION_SECONDS,
      },
    });
  },
  'multipart-upload-controller.getPresignedUrl'
);

/**
 * Record that a part has been uploaded (client sends ETag after uploading)
 */
export const recordPartUpload = asyncHandler(
  async (req: Request, res: Response) => {
    const { uploadId } = uploadIdParamsSchema.parse({
      uploadId: req.params.uploadId,
    });

    const { partNumber, etag } = req.body;

    if (!partNumber || !etag) {
      throw new AppError('Part number and ETag are required', 400);
    }

    // Get upload session
    const session =
      await multipartUploadService.getUploadSessionByUploadId(uploadId);

    // Validate part number
    if (partNumber < 1 || partNumber > session.totalParts) {
      throw new AppError(
        `Part number must be between 1 and ${session.totalParts}`,
        400
      );
    }

    // Record the part upload
    await multipartUploadService.addPartETag(session, partNumber, etag);

    logger.info(
      `✅ Recorded part ${partNumber} upload for session ${uploadId}`
    );

    res.status(200).json({
      success: true,
      message: 'Part upload recorded successfully',
    });
  },
  'multipart-upload-controller.recordPartUpload'
);

/**
 * Complete the multipart upload or single upload
 */
export const completeUpload = asyncHandler(
  async (req: Request, res: Response) => {
    const { uploadId } = uploadIdParamsSchema.parse({
      uploadId: req.params.uploadId,
    });

    const requestData = completeUploadSchema.parse(req.body);

    // Get upload session
    const session =
      await multipartUploadService.getUploadSessionByUploadId(uploadId);

    // Check if session is expired
    await checkSessionExpiration(session, uploadId);

    // Check if this is a single upload (no S3 multipart upload ID)
    const isSingleUpload = !session.s3UploadId;

    if (isSingleUpload) {
      // For single uploads, the file is already uploaded via PUT
      // Just verify and return the URL
      // Parts are not required for single uploads
      const url = `https://${process.env.AWS_S3_BUCKET_NAME}.s3.${process.env.AWS_S3_REGION}.amazonaws.com/${session.fileKey}`;

      // Mark session as completed
      await multipartUploadService.markUploadAsCompleted(uploadId);

      logger.info(`✅ Completed single upload: ${uploadId}`);

      res.status(200).json({
        success: true,
        message: 'Single upload completed successfully',
        data: {
          uploadId,
          fileKey: session.fileKey,
          url,
          completedAt: moment().toDate(),
        },
      });
    } else {
      // For multipart uploads, validate and complete
      // Ensure s3UploadId exists for multipart uploads
      if (!session.s3UploadId) {
        throw new AppError(
          'S3 upload ID is required for multipart uploads',
          400
        );
      }

      // Parts are required for multipart uploads
      if (!requestData.parts || requestData.parts.length === 0) {
        throw new AppError('Parts are required for multipart uploads', 400);
      }

      // Validate all parts are present
      if (requestData.parts.length !== session.totalParts) {
        throw new AppError(
          `Expected ${session.totalParts} parts, but received ${requestData.parts.length}`,
          400
        );
      }

      // Convert parts to S3 format
      const s3Parts = requestData.parts.map(part => ({
        PartNumber: part.partNumber,
        ETag: part.etag,
      }));

      // Complete multipart upload in S3
      const url = await s3MultipartService.completeMultipartUpload({
        fileKey: session.fileKey,
        uploadId: session.s3UploadId,
        parts: s3Parts,
      });

      // Mark session as completed
      await multipartUploadService.markUploadAsCompleted(uploadId);

      logger.info(`✅ Completed multipart upload: ${uploadId}`);

      res.status(200).json({
        success: true,
        message: 'Multipart upload completed successfully',
        data: {
          uploadId,
          fileKey: session.fileKey,
          url,
          completedAt: moment().toDate(),
        },
      });
    }
  },
  'multipart-upload-controller.completeUpload'
);

/**
 * Abort the multipart upload or single upload
 */
export const abortUpload = asyncHandler(async (req: Request, res: Response) => {
  const { uploadId } = uploadIdParamsSchema.parse({
    uploadId: req.params.uploadId,
  });

  // Get upload session
  const session =
    await multipartUploadService.getUploadSessionByUploadId(uploadId);

  // Check if this is a single upload
  if (session.s3UploadId) {
    // Abort multipart upload in S3
    await s3MultipartService.abortMultipartUpload(
      session.fileKey,
      session.s3UploadId
    );
    logger.info(`✅ Aborted multipart upload in S3: ${uploadId}`);
  } else {
    // For single uploads, the file is already uploaded, so we can't abort it in S3
    // But we can mark the session as aborted
    logger.info(
      `⚠️ Single upload ${uploadId} cannot be aborted in S3 (already uploaded), marking session as aborted`
    );
  }

  // Mark session as aborted
  await multipartUploadService.abortUploadSession(uploadId);

  logger.info(`✅ Aborted upload session: ${uploadId}`);

  res.status(200).json({
    success: true,
    message: 'Upload aborted successfully',
  });
}, 'multipart-upload-controller.abortUpload');

/**
 * Get upload status
 */
export const getUploadStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { uploadId } = uploadIdParamsSchema.parse({
      uploadId: req.params.uploadId,
    });

    // Get upload session
    const session =
      await multipartUploadService.getUploadSessionByUploadId(uploadId);

    // Calculate progress
    const uploadedParts = session.parts.filter(p => p.etag).length;
    const progress = Math.round((uploadedParts / session.totalParts) * 100);

    // Check if expired
    let status = session.status;
    if (moment().isAfter(moment(session.expiresAt))) {
      status = UPLOAD_STATUS.EXPIRED;
      if (session.status !== UPLOAD_STATUS.EXPIRED) {
        await multipartUploadService.updateUploadSessionStatus(
          uploadId,
          UPLOAD_STATUS.EXPIRED
        );
      }
    }

    res.status(200).json({
      success: true,
      message: 'Upload status retrieved successfully',
      data: {
        uploadId: session.uploadId,
        status,
        fileName: session.fileName,
        fileSize: session.fileSize,
        totalParts: session.totalParts,
        uploadedParts,
        progress,
        parts: session.parts.map(p => ({
          partNumber: p.partNumber,
          etag: p.etag || undefined,
          uploadedAt: p.uploadedAt || undefined,
        })),
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
      },
    });
  },
  'multipart-upload-controller.getUploadStatus'
);

/**
 * Resume an incomplete upload (get remaining parts to upload)
 */
export const resumeUpload = asyncHandler(
  async (req: Request, res: Response) => {
    const { uploadId } = uploadIdParamsSchema.parse({
      uploadId: req.params.uploadId,
    });

    // Get upload session
    const session =
      await multipartUploadService.getUploadSessionByUploadId(uploadId);

    // Check if session is expired
    await checkSessionExpiration(session, uploadId);

    // Check if already completed
    if (session.status === UPLOAD_STATUS.COMPLETED) {
      throw new AppError('Upload is already completed', 400);
    }

    // Get uploaded part numbers
    const uploadedParts = session.parts
      .filter(p => p.etag)
      .map(p => p.partNumber);

    // Calculate remaining parts
    const allParts = Array.from(
      { length: session.totalParts },
      (_, i) => i + 1
    );
    const remainingParts = allParts.filter(
      partNum => !uploadedParts.includes(partNum)
    );

    res.status(200).json({
      success: true,
      message: 'Upload resume information retrieved successfully',
      data: {
        uploadId: session.uploadId,
        fileKey: session.fileKey,
        fileName: session.fileName,
        fileSize: session.fileSize,
        totalParts: session.totalParts,
        chunkSize: session.chunkSize,
        uploadedParts,
        remainingParts,
        expiresAt: session.expiresAt,
      },
    });
  },
  'multipart-upload-controller.resumeUpload'
);
