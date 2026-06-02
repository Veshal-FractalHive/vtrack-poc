import GeneratedReportModel from '../../../models/db/generated-report-model.js';
import { AppError } from '../../../utils/AppError.js';

export type CreateGeneratedReportParams = {
  school: string;
  curriculum: string;
  grade: string;
  division: string[];
  etherId: string;
  studentName: string;
  s3Key: string;
  week?: string;
  generatedAt?: Date;
};

export type ClassGradeDivision = {
  grade: string;
  division: string;
};

export type ListGeneratedReportsFilter =
  | { role: 'student'; etherId: string }
  | {
      role: 'teacher';
      school: string;
      curriculum: string;
      classes: ClassGradeDivision[];
    };

export type DateRange = {
  startDate: Date;
  endDate: Date;
};

export type PaginationParams = {
  page: number;
  limit: number;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
};

export async function createGeneratedReport(
  params: CreateGeneratedReportParams
): Promise<{ _id: string }> {
  const doc = await GeneratedReportModel.create({
    ...params,
    generatedAt: params.generatedAt ?? new Date(),
  });
  return { _id: doc._id.toString() };
}

/**
 * Get all generated reports in a date range for download (filter by generatedAt).
 * For student: by etherId. For teacher: by classes; optional etherIds (or etherId) to filter by student(s).
 * Returns full docs including s3Key for presigned URL generation.
 */
export async function getGeneratedReportsForDownload(
  filter: ListGeneratedReportsFilter,
  dateRange: DateRange,
  options?: { etherId?: string; etherIds?: string[] }
) {
  let query: Record<string, unknown>;

  if (filter.role === 'student') {
    query = { etherId: filter.etherId };
  } else {
    if (!filter.classes || filter.classes.length === 0) {
      return [];
    }
    query = {
      school: filter.school,
      curriculum: filter.curriculum,
      $or: filter.classes.map(c => ({
        grade: c.grade,
        division: c.division,
      })),
    } as Record<string, unknown>;
    if (options?.etherIds?.length) {
      query.etherId = { $in: options.etherIds };
    } else if (options?.etherId) {
      query.etherId = options.etherId;
    }
  }

  query.generatedAt = {
    $gte: dateRange.startDate,
    $lte: dateRange.endDate,
  };

  return GeneratedReportModel.find(query).lean();
}

/**
 * List generated reports with pagination. For student: by etherId. For teacher: by school, curriculum and assigned classes.
 * Optional dateRange filters by generatedAt (inclusive). Optional etherIds (teacher only) filters by student IDs.
 */
export async function listGeneratedReports(
  filter: ListGeneratedReportsFilter,
  pagination: PaginationParams,
  dateRange?: DateRange,
  options?: { etherIds?: string[]; searchKey?: string }
) {
  const {
    page,
    limit,
    sortField = 'generatedAt',
    sortOrder = 'desc',
  } = pagination;
  const skip = (page - 1) * limit;
  const sort: Record<string, 1 | -1> = {
    [sortField]: sortOrder === 'asc' ? 1 : -1,
  };

  let query: Record<string, unknown>;

  if (filter.role === 'student') {
    query = { etherId: filter.etherId };
  } else {
    if (!filter.classes || filter.classes.length === 0) {
      return {
        data: [],
        pagination: {
          page,
          limit,
          totalCount: 0,
          totalPages: 0,
        },
      };
    }
    query = {
      school: filter.school,
      curriculum: filter.curriculum,
      $or: filter.classes.map(c => ({
        grade: c.grade,
        division: c.division,
      })),
    } as Record<string, unknown>;
    if (options?.etherIds?.length) {
      query.etherId = { $in: options.etherIds };
    }
  }

  if (dateRange) {
    query.generatedAt = {
      $gte: dateRange.startDate,
      $lte: dateRange.endDate,
    };
  }
  if (options?.searchKey?.trim()) {
    query.studentName = {
      $regex: options.searchKey.trim(),
      $options: 'i',
    };
  }

  const [data, totalCount] = await Promise.all([
    GeneratedReportModel.find(query)
      .select('-s3Key')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    GeneratedReportModel.countDocuments(query),
  ]);

  return {
    data,
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  };
}
