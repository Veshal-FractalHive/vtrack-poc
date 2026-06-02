import mongoose from 'mongoose';
import userInfoSchema from '../helpers/user-info.js';
import {
  UPLOAD_STATUS,
  DEFAULT_CHUNK_SIZE,
  MAX_CHUNK_SIZE,
} from '../../utils/constants/multipart-upload.js';

const partSchema = new mongoose.Schema(
  {
    partNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    etag: {
      type: String,
      default: null,
    },
    uploadedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const multipartUploadSchema = new mongoose.Schema(
  {
    uploadId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    fileKey: {
      type: String,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 0,
    },
    contentType: {
      type: String,
      required: true,
    },
    s3UploadId: {
      type: String,
      required: false, // Not required for single PUT uploads
      default: null,
    },
    totalParts: {
      type: Number,
      required: true,
      min: 1,
      max: 10000,
    },
    chunkSize: {
      type: Number,
      required: true,
      min: 1, // Allow any size for single uploads (can be less than DEFAULT_CHUNK_SIZE)
      max: MAX_CHUNK_SIZE, // Maximum can be in MBs or up to 1GB
    },
    parts: {
      type: [partSchema],
      default: [],
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(UPLOAD_STATUS),
      default: UPLOAD_STATUS.INITIATED,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    userInfo: {
      type: userInfoSchema,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Index for cleanup queries
multipartUploadSchema.index({ expiresAt: 1, status: 1 });

// Index for user-based queries (if userInfo is provided)
multipartUploadSchema.index({ 'userInfo.createdBy': 1, status: 1 });

export interface MultipartUploadDocument extends mongoose.Document {
  uploadId: string;
  fileKey: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  s3UploadId: string | null;
  totalParts: number;
  chunkSize: number;
  parts: Array<{
    partNumber: number;
    etag?: string | null;
    uploadedAt?: Date | null;
  }>;
  status: string;
  expiresAt: Date;
  userInfo?: {
    name: string;
    email: string;
    createdBy: string;
    updatedBy: string;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

const MultipartUpload = mongoose.model<MultipartUploadDocument>(
  'MultipartUpload',
  multipartUploadSchema
);

export default MultipartUpload;
