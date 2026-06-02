import moment from 'moment';
import { Request, Response } from 'express';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as generatedReportService from '../services/db/report-schedule/generated-report-service.js';
import {
  getPresignedDownloadUrl,
  getObjectBuffer,
} from '../services/external/s3/upload-file.js';
import {
  buildReportsZip,
  uploadZipAndGetDownloadUrl,
} from '../services/db/report-schedule/report-zip-service.js';
import * as PAGINATION_CONSTANTS from '../utils/constants/pagination.js';

/**
 * Get last week date range (Monday 00:00 to Sunday 23:59 UTC).
 */
function getLastWeekDateRange(): { startDate: Date; endDate: Date } {
  const prevWeekMonday = moment()
    .utc()
    .subtract(7, 'days')
    .startOf('week')
    .add(1, 'day')
    .startOf('day');
  const weekEnd = prevWeekMonday.clone().add(6, 'days').endOf('day');
  return {
    startDate: prevWeekMonday.toDate(),
    endDate: weekEnd.toDate(),
  };
}

/**
 * Parse optional studentIds from body (array of etherIds or single string). Returns trimmed non-empty array or undefined.
 */
function parseStudentIds(body: Record<string, unknown>): string[] | undefined {
  const raw = body.studentIds;
  if (Array.isArray(raw)) {
    const ids = raw
      .filter((id): id is string => typeof id === 'string' && id.trim() !== '')
      .map(id => id.trim());
    return ids.length ? ids : undefined;
  }
  if (typeof raw === 'string' && raw.trim()) {
    return [raw.trim()];
  }
  return undefined;
}

/**
 * Parse optional startDate/endDate from body (ISO or YYYY-MM-DD). Returns start of day and end of day.
 */
function parseDateRange(
  startDateStr?: string,
  endDateStr?: string
): { startDate: Date; endDate: Date } | undefined {
  if (!startDateStr || !endDateStr) return undefined;
  const start = moment.utc(startDateStr).startOf('day');
  const end = moment.utc(endDateStr).endOf('day');
  if (!start.isValid() || !end.isValid() || start.isAfter(end)) {
    return undefined;
  }
  return { startDate: start.toDate(), endDate: end.toDate() };
}

/**
 * Get date range for the user's academic year (Indian/CBSE-style: April fromYear to March toYear).
 * Same year (from === to) returns calendar year Jan 1-Dec 31. Returns undefined if academic year is missing or invalid.
 */
function getAcademicYearDateRange(user: {
  academicYear?: { from?: string; to?: string };
}): { startDate: Date; endDate: Date } | undefined {
  const fromStr = user.academicYear?.from?.trim();
  const toStr = user.academicYear?.to?.trim();
  if (!fromStr || !toStr) return undefined;
  const fromYear = parseInt(fromStr, 10);
  const toYear = parseInt(toStr, 10);
  if (Number.isNaN(fromYear) || Number.isNaN(toYear) || fromYear > toYear) {
    return undefined;
  }
  if (fromYear === toYear) {
    const start = moment
      .utc({ year: fromYear, month: 0, day: 1 })
      .startOf('day');
    const end = moment.utc({ year: fromYear, month: 11, day: 31 }).endOf('day');
    return { startDate: start.toDate(), endDate: end.toDate() };
  }
  const start = moment.utc({ year: fromYear, month: 3, day: 1 }).startOf('day');
  const end = moment.utc({ year: toYear, month: 2, day: 31 }).endOf('day');
  return { startDate: start.toDate(), endDate: end.toDate() };
}

/**
 * List weekly reports (POST). Student: reports for req.user.etherId. Teacher: reports for all students in assigned classes.
 * Body: page, limit, sortField, sortOrder, startDate?, endDate?, studentIds? (teacher: filter by etherIds). Default date range is previous week when startDate/endDate omitted.
 */
export const listWeeklyReports = asyncHandler(
  async (req: Request, res: Response) => {
    const user = req.user;
    const body = req.body || {};
    const studentIds = parseStudentIds(body);
    const searchKey =
      typeof body.searchKey === 'string' ? body.searchKey.trim() : '';
    const page =
      typeof body.page === 'number'
        ? body.page
        : parseInt(String(body.page), 10) || PAGINATION_CONSTANTS.DEFAULT_PAGE;
    const limit =
      typeof body.limit === 'number'
        ? body.limit
        : parseInt(String(body.limit), 10) ||
          PAGINATION_CONSTANTS.DEFAULT_LIMIT;
    const sortField =
      typeof body.sortField === 'string' ? body.sortField : 'generatedAt';
    const sortOrder =
      body.sortOrder === 'asc' || body.sortOrder === 'desc'
        ? body.sortOrder
        : ('desc' as const);

    if (page < 1 || limit < 1) {
      throw new AppError(
        page < 1
          ? PAGINATION_CONSTANTS.PAGINATION_ERRORS.INVALID_PAGE
          : PAGINATION_CONSTANTS.PAGINATION_ERRORS.INVALID_LIMIT,
        400
      );
    }

    const explicitRange = parseDateRange(body.startDate, body.endDate);
    const dateRange = explicitRange ?? getLastWeekDateRange();

    const filter =
      user.role === 'student'
        ? { role: 'student' as const, etherId: user.etherId }
        : {
            role: 'teacher' as const,
            school: user.school || '',
            curriculum: user.curriculum || 'CBSE',
            classes: (user.classTeacherFor || user.classes || []).map(c => ({
              grade: c.grade,
              division: c.division,
            })),
          };

    const listOptions =
      user.role === 'teacher'
        ? {
            ...(studentIds ? { etherIds: studentIds } : {}),
            ...(searchKey ? { searchKey } : {}),
          }
        : searchKey
          ? { searchKey }
          : undefined;
    const result = await generatedReportService.listGeneratedReports(
      filter,
      { page, limit, sortField, sortOrder },
      dateRange,
      listOptions
    );

    res.status(200).json({
      success: true,
      message: 'Weekly reports fetched successfully.',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'weekly-report-controller.listWeeklyReports'
);

/**
 * Get download URLs for reports in a date range (POST). Body: startDate?, endDate?, studentIds? (teacher: filter by etherIds), etherId? (teacher, single student, deprecated in favour of studentIds).
 * Filters by generatedAt between startDate and endDate. Default date range is previous week when startDate/endDate omitted.
 * Returns reportUrls: { [etherId]: { [generatedAtISO]: presignedUrl } } so each student can have multiple reports (e.g. weekly) in the range.
 */
export const getWeeklyReportDownloadUrl = asyncHandler(
  async (req: Request, res: Response) => {
    const user = req.user;
    const body = req.body || {};
    const explicitRange = parseDateRange(body.startDate, body.endDate);
    const dateRange = explicitRange ?? getLastWeekDateRange();
    const studentIds = parseStudentIds(body);
    const singleEtherId =
      typeof body.etherId === 'string' && body.etherId.trim()
        ? body.etherId.trim()
        : undefined;
    const downloadOptions =
      user.role === 'teacher'
        ? studentIds?.length
          ? { etherIds: studentIds }
          : singleEtherId
            ? { etherId: singleEtherId }
            : undefined
        : undefined;

    const filter =
      user.role === 'student'
        ? { role: 'student' as const, etherId: user.etherId }
        : {
            role: 'teacher' as const,
            school: user.school || '',
            curriculum: user.curriculum || 'CBSE',
            classes: (user.classTeacherFor || user.classes || []).map(c => ({
              grade: c.grade,
              division: c.division,
            })),
          };

    const reports = await generatedReportService.getGeneratedReportsForDownload(
      filter,
      dateRange,
      downloadOptions
    );

    const reportUrls: Record<string, Record<string, string>> = {};
    for (const report of reports) {
      if (!reportUrls[report.etherId]) {
        reportUrls[report.etherId] = {};
      }
      const generatedAtISO = new Date(report.generatedAt).toISOString();
      reportUrls[report.etherId][generatedAtISO] =
        await getPresignedDownloadUrl(report.s3Key);
    }

    res.status(200).json({
      success: true,
      message: 'Download URLs generated.',
      data: { reportUrls },
    });
  },
  'weekly-report-controller.getWeeklyReportDownloadUrl'
);

/**
 * Build a zip of all weekly reports in a date range and return a single download URL.
 * Default date range is academic year when startDate/endDate are omitted; falls back to previous week.
 * Zip structure:
 *  - One folder per student: folder name = etherId
 *  - Inside each folder: one PDF per week, filename: {Name}_{Grade}_{Division}_{WeekStart}---{WeekEnd}_report.pdf
 */
export const downloadAllReportsAsZip = asyncHandler(
  async (req: Request, res: Response) => {
    const user = req.user;
    const body = req.body || {};
    const explicitRange = parseDateRange(body.startDate, body.endDate);
    const dateRange =
      explicitRange ?? getAcademicYearDateRange(user) ?? getLastWeekDateRange();
    const studentIds = parseStudentIds(body);
    const singleEtherId =
      typeof body.etherId === 'string' && body.etherId.trim()
        ? body.etherId.trim()
        : undefined;
    const downloadOptions =
      user.role === 'teacher'
        ? studentIds?.length
          ? { etherIds: studentIds }
          : singleEtherId
            ? { etherId: singleEtherId }
            : undefined
        : undefined;

    const filter =
      user.role === 'student'
        ? { role: 'student' as const, etherId: user.etherId }
        : {
            role: 'teacher' as const,
            school: user.school || '',
            curriculum: user.curriculum || 'CBSE',
            classes: (user.classTeacherFor || user.classes || []).map(c => ({
              grade: c.grade,
              division: c.division,
            })),
          };

    const reports = await generatedReportService.getGeneratedReportsForDownload(
      filter,
      dateRange,
      downloadOptions
    );

    if (!reports.length) {
      res.status(404).json({
        success: false,
        message: 'No reports found for the given filters.',
      });
      return;
    }

    // Optional safety limit to avoid extremely large zips
    const MAX_REPORTS = 200;
    if (reports.length > MAX_REPORTS) {
      res.status(400).json({
        success: false,
        message:
          'Too many reports to download at once. Please narrow the date range or student selection.',
      });
      return;
    }

    const zipBuffer = await buildReportsZip(reports as any, getObjectBuffer);
    const downloadUrl = await uploadZipAndGetDownloadUrl(zipBuffer);

    res.status(200).json({
      success: true,
      message: 'Zip download URL generated.',
      data: { downloadUrl },
    });
  },
  'weekly-report-controller.downloadAllReportsAsZip'
);
