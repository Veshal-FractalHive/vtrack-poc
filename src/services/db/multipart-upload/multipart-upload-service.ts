import moment from 'moment';
import MultipartUpload, {
  MultipartUploadDocument,
} from '../../../models/db/multipart-upload-model.js';
import { AppError } from '../../../utils/AppError.js';
import { UPLOAD_STATUS } from '../../../utils/constants/multipart-upload.js';
import mongoose from 'mongoose';

export const createUploadSession = async (sessionData: {
  uploadId: string;
  fileKey: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  s3UploadId: string | null;
  totalParts: number;
  chunkSize: number;
  expiresAt: Date;
  userInfo?: {
    name: string;
    email: string;
    createdBy: string;
    updatedBy: string;
  } | null;
}) => {
  return await MultipartUpload.create(sessionData);
};

export const getUploadSessionByUploadId = async (uploadId: string) => {
  const session = await MultipartUpload.findOne({ uploadId });
  if (!session) {
    throw new AppError('Upload session not found', 404);
  }
  return session;
};

export const updateUploadSessionStatus = async (
  uploadId: string,
  status: string
) => {
  return await MultipartUpload.findOneAndUpdate(
    { uploadId },
    { status },
    { new: true }
  );
};

export const addPartETag = async (
  session: MultipartUploadDocument,
  partNumber: number,
  etag: string
) => {
  // Check if part already exists
  const existingPartIndex = session.parts.findIndex(
    (p: { partNumber: number }) => p.partNumber === partNumber
  );

  const partData = {
    partNumber,
    etag,
    uploadedAt: moment().toDate(),
  };

  if (existingPartIndex >= 0) {
    // Update existing part
    session.parts[existingPartIndex] = partData;
  } else {
    // Add new part
    session.parts.push(partData);
  }

  // Update status to in-progress if not already
  if (session.status === UPLOAD_STATUS.INITIATED) {
    session.status = UPLOAD_STATUS.IN_PROGRESS;
  }

  await session.save();
  return session;
};

export const markUploadAsCompleted = async (uploadId: string) => {
  return await MultipartUpload.findOneAndUpdate(
    { uploadId },
    { status: UPLOAD_STATUS.COMPLETED },
    { new: true }
  );
};

export const abortUploadSession = async (uploadId: string) => {
  return await MultipartUpload.findOneAndUpdate(
    { uploadId },
    { status: UPLOAD_STATUS.ABORTED },
    { new: true }
  );
};

export const getExpiredUploadSessions = async () => {
  return await MultipartUpload.find({
    expiresAt: { $lt: new Date() },
    status: { $in: [UPLOAD_STATUS.INITIATED, UPLOAD_STATUS.IN_PROGRESS] },
  });
};

export const markSessionsAsExpired = async (uploadIds: string[]) => {
  return await MultipartUpload.updateMany(
    { uploadId: { $in: uploadIds } },
    { status: UPLOAD_STATUS.EXPIRED }
  );
};

export const deleteUploadSession = async (uploadId: string) => {
  return await MultipartUpload.findOneAndDelete({ uploadId });
};

export const getUploadSessionsByStatus = async (status: string) => {
  return await MultipartUpload.find({ status }).lean();
};

export const getUploadSessionsByUser = async (
  userId: string,
  status?: string
) => {
  const query: any = { 'userInfo.createdBy': userId };
  if (status) {
    query.status = status;
  }
  return await MultipartUpload.find(query).lean();
};
