import { Router } from 'express';
import * as multipartUploadController from '../../controllers/multipart-upload-controller.js';

const router = Router();

// Initiate a new multipart upload
router.post('/initiate', multipartUploadController.initiateUpload);

// Get presigned URL for a specific part
router.get(
  '/presigned-url/:uploadId/:partNumber',
  multipartUploadController.getPresignedUrl
);

// Record that a part has been uploaded (client sends ETag)
router.post(
  '/record-part/:uploadId',
  multipartUploadController.recordPartUpload
);

// Complete the multipart upload
router.post('/complete/:uploadId', multipartUploadController.completeUpload);

// Abort the multipart upload
router.post('/abort/:uploadId', multipartUploadController.abortUpload);

// Get upload status
router.get('/status/:uploadId', multipartUploadController.getUploadStatus);

// Resume an incomplete upload
router.get('/resume/:uploadId', multipartUploadController.resumeUpload);

export default router;
