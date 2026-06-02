export interface InitiateUploadRequest {
  fileName: string;
  fileSize: number;
  contentType: string;
  folder?: string;
}

export interface InitiateUploadResponse {
  uploadId: string;
  fileKey: string;
  totalParts: number;
  chunkSize: number;
  expiresAt: Date;
}

export interface PresignedUrlRequest {
  uploadId: string;
  partNumber: number;
}

export interface PresignedUrlResponse {
  presignedUrl: string;
  partNumber: number;
  expiresIn: number;
}

export interface PartETag {
  partNumber: number;
  etag: string;
}

export interface CompleteUploadRequest {
  parts: PartETag[];
}

export interface CompleteUploadResponse {
  uploadId: string;
  fileKey: string;
  url: string;
  completedAt: Date;
}

export interface UploadStatusResponse {
  uploadId: string;
  status: 'initiated' | 'in-progress' | 'completed' | 'aborted' | 'expired';
  fileName: string;
  fileSize: number;
  totalParts: number;
  uploadedParts: number;
  progress: number; // percentage
  parts: Array<{
    partNumber: number;
    etag?: string;
    uploadedAt?: Date;
  }>;
  expiresAt: Date;
  createdAt: Date;
}

export interface ResumeUploadResponse {
  uploadId: string;
  fileKey: string;
  fileName: string;
  fileSize: number;
  totalParts: number;
  chunkSize: number;
  uploadedParts: number[];
  remainingParts: number[];
  expiresAt: Date;
}
