import moment from 'moment';
import { MultipartUploadDocument } from '../models/db/multipart-upload-model.js';
import * as multipartUploadService from '../services/db/multipart-upload/multipart-upload-service.js';
import { AppError } from './AppError.js';
import { UPLOAD_STATUS } from './constants/multipart-upload.js';

/**
 * Check if upload session has expired and throw error if it has
 * @param session - The upload session document
 * @param uploadId - The upload ID for updating status
 * @throws AppError with status 410 if session is expired
 */
export const checkSessionExpiration = async (
  session: MultipartUploadDocument,
  uploadId: string
): Promise<void> => {
  if (moment().isAfter(moment(session.expiresAt))) {
    await multipartUploadService.updateUploadSessionStatus(
      uploadId,
      UPLOAD_STATUS.EXPIRED
    );
    throw new AppError('Upload session has expired', 410);
  }
};
