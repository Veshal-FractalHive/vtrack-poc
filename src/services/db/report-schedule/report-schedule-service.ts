import ReportScheduleModel from '../../../models/db/report-schedule-model.js';
import * as ReportScheduleTypes from '../../../types/weekly-report-types.js';
import { AppError } from '../../../utils/AppError.js';
import * as PAGINATION_CONSTANTS from '../../../utils/constants/pagination.js';
import { REPORT_STATUS } from '../../../utils/constants/report-schedule.js';

export const createReportSchedule = async (
  reportSchedule: ReportScheduleTypes.ReportSchedule
) => await ReportScheduleModel.create(reportSchedule);

export const findAllReportSchedules = async (
  school: string,
  grade: string,
  page: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC
) => {
  const query: Record<string, unknown> = { school };

  if (grade && grade !== '') {
    query.grade = grade;
  }

  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const totalCount = await ReportScheduleModel.countDocuments(query);

  const reportSchedules = await ReportScheduleModel.find(query)
    .skip(skip)
    .limit(limit)
    .sort({ [sortField]: sortDirection });

  return {
    reportSchedules,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    totalCount,
    limit,
  };
};

export const getReportStatisticsBySchool = async (school: string) => {
  const [stats] = await ReportScheduleModel.aggregate([
    /* Match school */
    {
      $match: { school },
    },

    /* Group report statistics */
    {
      $group: {
        _id: '$school',
        totalReportsGenerated: { $sum: 1 },
        completedCount: {
          $sum: {
            $cond: [{ $eq: ['$status', REPORT_STATUS.COMPLETED] }, 1, 0],
          },
        },
      },
    },

    /* Calculate success rate */
    {
      $project: {
        _id: 0,
        school: '$_id',
        totalReportsGenerated: 1,
        successRate: {
          $cond: [
            { $eq: ['$totalReportsGenerated', 0] },
            0,
            {
              $multiply: [
                { $divide: ['$completedCount', '$totalReportsGenerated'] },
                100,
              ],
            },
          ],
        },
      },
    },

    /* Lookup agenda jobs */
    {
      $lookup: {
        from: 'agendaJobs',
        let: { school: '$school' },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ['$data.school', '$$school'],
              },
            },
          },
          {
            $match: {
              nextRunAt: { $ne: null },
            },
          },
          {
            $sort: { nextRunAt: 1 }, // earliest upcoming run
          },
          {
            $limit: 1,
          },
          {
            $project: {
              _id: 0,
              nextRunAt: 1,
            },
          },
        ],
        as: 'nextRun',
      },
    },

    /* Flatten nextRunAt */
    {
      $addFields: {
        nextRunAt: {
          $ifNull: [{ $arrayElemAt: ['$nextRun.nextRunAt', 0] }, null],
        },
      },
    },

    {
      $project: {
        nextRun: 0,
      },
    },
  ]);

  return (
    stats ?? {
      totalReportsGenerated: 0,
      successRate: 0,
      nextRunAt: null,
    }
  );
};

export const findReportScheduleById = async (id: string) =>
  await ReportScheduleModel.findById(id);

export const updateReportSchedule = async (
  id: string,
  reportSchedule: Partial<ReportScheduleTypes.UpdateReportSchedule>
) => {
  const updated = await ReportScheduleModel.findByIdAndUpdate(
    id,
    reportSchedule,
    {
      new: true,
    }
  );
  if (!updated) {
    throw new AppError('Report schedule not found', 404);
  }
  return updated;
};

export const deleteReportSchedule = async (id: string) =>
  await ReportScheduleModel.findByIdAndDelete(id);

export const checkConfig = async (
  school: string,
  curriculum: string,
  grade: string,
  division?: string[]
) => {
  const query: Record<string, unknown> = { school, curriculum, grade };
  if (division) {
    query.division = division;
  }
  return await ReportScheduleModel.findOne(query);
};
