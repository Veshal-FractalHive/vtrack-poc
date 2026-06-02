import archiver from 'archiver';
import moment from 'moment';
import { nanoid } from 'nanoid';
import { AppError } from '../../../utils/AppError.js';
import {
  uploadFile,
  getPresignedDownloadUrl,
} from '../../external/s3/upload-file.js';

type GeneratedReportDoc = {
  school: string;
  curriculum: string;
  grade: string;
  division: string[] | string;
  etherId: string;
  studentName: string;
  s3Key: string;
  generatedAt: Date | string;
};

function sanitizeForFile(value: string, fallback: string): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return fallback;
  return trimmed.replace(/[^a-zA-Z0-9]/g, '-');
}

/** Folder name in zip: StudentName-etherId so teachers can identify students. */
function getFolderName(report: GeneratedReportDoc): string {
  const namePart = sanitizeForFile(report.studentName, 'Student');
  return `${namePart}-${report.etherId}`;
}

function formatWeekRangeForFile(date: Date | string): string {
  const m = moment(date).utc().startOf('day');
  if (!m.isValid()) {
    return 'week';
  }

  // Align with existing weekly logic: Monday to Sunday
  const startOfWeek = m.clone().startOf('week').add(1, 'day').startOf('day');
  const endOfWeek = startOfWeek.clone().add(6, 'days').endOf('day');

  const startStr = startOfWeek.format('MMM-DD--YYYY');
  const endStr = endOfWeek.format('MMM-DD--YYYY');

  // Example: Mar-09--2026---Mar-15--2026
  return `${startStr}---${endStr}`;
}

export function getZipEntryFileName(report: GeneratedReportDoc): string {
  const studentNameForFile = sanitizeForFile(report.studentName, 'Student');
  const gradeForFile = sanitizeForFile(report.grade, 'Grade');
  const divisionValue = Array.isArray(report.division)
    ? report.division.join('-')
    : report.division;
  const divisionForFile = sanitizeForFile(divisionValue || '', 'Division');
  const weekForFile = formatWeekRangeForFile(report.generatedAt);

  return `${studentNameForFile}_${gradeForFile}_${divisionForFile}_${weekForFile}_report.pdf`;
}

export async function buildReportsZip(
  reports: GeneratedReportDoc[],
  getPdfBuffer: (s3Key: string) => Promise<Buffer>
): Promise<Buffer> {
  if (!reports.length) {
    throw new AppError('No reports provided to build zip.', 400);
  }

  const archive = archiver('zip', { zlib: { level: 9 } });
  const chunks: Buffer[] = [];

  archive.on('data', chunk => {
    chunks.push(chunk as Buffer);
  });

  const bufferPromise = new Promise<Buffer>((resolve, reject) => {
    archive.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    archive.on('error', err => {
      reject(err);
    });
  });

  // Track duplicates per student/week
  const seen: Record<string, boolean> = {};

  for (const report of reports) {
    const fileName = getZipEntryFileName(report);
    const folderName = getFolderName(report);
    const weekKey = formatWeekRangeForFile(report.generatedAt);
    const basePath = `${folderName}/${fileName}`;
    let entryPath = basePath;
    let counter = 1;

    const seenKey = `${report.etherId}:${weekKey}`;
    if (seen[seenKey]) {
      // If same student & week already exists, add a numeric suffix
      const dotIndex = fileName.lastIndexOf('.');
      const namePart = dotIndex === -1 ? fileName : fileName.slice(0, dotIndex);
      const extPart = dotIndex === -1 ? '' : fileName.slice(dotIndex);
      while (seen[`${seenKey}#${counter}`]) {
        counter += 1;
      }
      entryPath = `${folderName}/${namePart}_${counter}${extPart}`;
      seen[`${seenKey}#${counter}`] = true;
    } else {
      seen[seenKey] = true;
    }

    const pdfBuffer = await getPdfBuffer(report.s3Key);
    archive.append(pdfBuffer, { name: entryPath });
  }

  await archive.finalize();

  return bufferPromise;
}

export async function uploadZipAndGetDownloadUrl(
  zipBuffer: Buffer
): Promise<string> {
  if (!zipBuffer || !zipBuffer.length) {
    throw new AppError('Zip buffer is empty.', 500);
  }

  const key = `Reports/zip-downloads/${Date.now()}-${nanoid(10)}.zip`;

  await uploadFile(key, zipBuffer, 'application/zip');

  const url = await getPresignedDownloadUrl(key);
  return url;
}
