import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import logger from '../../../config/logger.js';
import s3Client from '../../../config/s3.js';
import { AppError } from '../../../utils/AppError.js';

type UploadReportParams = {
  pdfBuffer: Buffer;
  school: string;
  curriculum: string;
  grade: string;
  division: string | string[];
  week: string;
  studentName: string;
};

export async function generateSignedUrl(key: string) {
  try {
    const command = new PutObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET_NAME!,
      Key: key,
    });

    return await getSignedUrl(s3Client, command, { expiresIn: 3600 });
  } catch (error) {
    logger.error(`Error in generateSignedUrl: ${error}`);
    throw error;
  }
}

/**
 * Generate a presigned URL for downloading a file from S3 (e.g. weekly report PDF).
 */
export async function getPresignedDownloadUrl(
  s3Key: string,
  expiresInSeconds: number = 900
): Promise<string> {
  try {
    const bucketName = process.env.AWS_S3_BUCKET_NAME;
    if (!bucketName) {
      throw new AppError('AWS_S3_BUCKET_NAME is not configured.', 500);
    }
    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: s3Key,
    });
    return await getSignedUrl(s3Client, command, {
      expiresIn: expiresInSeconds,
    });
  } catch (error) {
    logger.error(`Error in getPresignedDownloadUrl: ${error}`);
    throw error;
  }
}

/**
 * Fetch an object from S3 and return its contents as a Buffer.
 */
export async function getObjectBuffer(s3Key: string): Promise<Buffer> {
  try {
    const bucketName = process.env.AWS_S3_BUCKET_NAME;
    if (!bucketName) {
      throw new AppError('AWS_S3_BUCKET_NAME is not configured.', 500);
    }
    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: s3Key,
    });
    const response = await s3Client.send(command);
    if (!response.Body) {
      throw new AppError(`No data returned from S3 for key: ${s3Key}`, 500);
    }
    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as any) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch (error) {
    logger.error(`Error in getObjectBuffer for key ${s3Key}: ${error}`);
    throw error;
  }
}

export async function uploadFile(
  key: string,
  file: Buffer,
  contentType: string
) {
  try {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET_NAME!,
        Key: key,
        Body: file,
        ContentType: contentType,
      })
    );

    const publicUrl = `https://${process.env.AWS_S3_BUCKET_NAME}.s3.${process.env.AWS_S3_REGION}.amazonaws.com/${key}`;

    return { key, url: publicUrl };
  } catch (error) {
    logger.error(`Error in uploadFile: ${error}`);
    throw error;
  }
}

export const uploadStudentReportToS3 = async ({
  pdfBuffer,
  school,
  curriculum,
  grade,
  division,
  week,
  studentName,
}: UploadReportParams): Promise<string> => {
  try {
    const bucketName = process.env.AWS_S3_BUCKET_NAME;
    if (!bucketName) {
      throw new AppError('AWS_S3_BUCKET_NAME is not configured.', 500);
    }

    // Sanitize file names
    const studentNameForFile =
      studentName.replace(/[^a-zA-Z0-9]/g, '-') || 'report';
    const gradeForFile = grade || 'grade';
    const divisionForFile = Array.isArray(division)
      ? division.join('-')
      : division;
    const weekForFile = week.replace(/[^a-zA-Z0-9]/g, '-') || 'week';
    const schoolFolder = school.replace(/[^a-zA-Z0-9]/g, '_') || 'School';
    const curriculumFolder =
      curriculum.replace(/[^a-zA-Z0-9]/g, '_') || 'Curriculum';

    // Final filename
    const fileName = `${studentNameForFile}_${gradeForFile}_${divisionForFile}_${weekForFile}_report.pdf`;

    // S3 key: Reports/School/Curriculum/Grade/Division/Week/filename.pdf
    const s3Key = `Reports/${schoolFolder}/${curriculumFolder}/${gradeForFile}/${divisionForFile}/${weekForFile}/${fileName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: s3Key,
        Body: pdfBuffer,
        ContentType: 'application/pdf',
      })
    );

    logger.info(`✅ Uploaded report to S3: ${s3Key}`);
    return s3Key;
  } catch (error) {
    logger.error(`Error in uploadStudentReportToS3: ${error}`);
    throw error;
  }
};
