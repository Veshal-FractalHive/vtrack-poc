import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { PassThrough } from 'stream';
import archiver from 'archiver';
import { validateObjectId } from '../validations/helpers/objectId-validation.js';
import * as reportScheduleService from '../services/db/report-schedule/report-schedule-service.js';
import * as reportScheduleValidation from '../validations/default-quiz-validations.js';
import * as easyPlanService from '../services/external/easyplan/accademics.js';
import { AppError } from '../utils/AppError.js';
import { PaginationInfo } from '../types/express.js';
import { generateCompleteReport } from '../services/db/report-schedule/report-generation.js';
import { generatePDFFromReport } from '../services/external/report-generation/pdf-report-service.js';
import * as reportScheduleAgenda from '../services/schedule/report-schedule-agenda.js';
import { uploadStudentReportToS3 } from '../services/external/s3/upload-file.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getAllReportSchedules = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;
    const { grade = '' } = req.query;
    const result = await reportScheduleService.findAllReportSchedules(
      req.user?.school[0] || '',
      grade as string,
      page,
      limit,
      sortField,
      sortOrder
    );
    res.status(200).json({
      success: true,
      message: 'Report schedules fetched successfully!',
      data: {
        reportSchedules: result.reportSchedules,
        pagination: {
          currentPage: page,
          totalPages: result.totalPages,
          totalCount: result.totalCount,
          limit: limit,
        },
      },
    });
  },
  'report-schedule-controller.getAllReportSchedules'
);

export const getReportStatistics = asyncHandler(
  async (req: Request, res: Response) => {
    const statistics = await reportScheduleService.getReportStatisticsBySchool(
      req.user?.school[0] || ''
    );
    res.status(200).json({
      success: true,
      message: 'Report statistics fetched successfully!',
      data: statistics,
    });
  },
  'report-schedule-controller.getReportStatistics'
);

export const getReportScheduleById = asyncHandler(
  async (req: Request, res: Response) => {
    validateObjectId(req.params.id);

    const reportSchedule = await reportScheduleService.findReportScheduleById(
      req.params.id
    );

    res.status(200).json({
      success: true,
      message: 'Report schedule fetched successfully!',
      data: reportSchedule,
    });
  },
  'report-schedule-controller.getReportScheduleById'
);

export const createReportSchedule = asyncHandler(
  async (req: Request, res: Response) => {
    const validatedData =
      reportScheduleValidation.createScheduleWeeklyReportSchema.parse(req.body);

    // Sort divisions to ensures consistency
    validatedData.division.sort();

    const existingSchedule = await reportScheduleService.checkConfig(
      validatedData.school,
      validatedData.curriculum,
      validatedData.grade,
      validatedData.division
    );

    let reportSchedule;
    let message = 'Report schedule created successfully!';
    let statusCode = 201;

    if (existingSchedule) {
      // Update existing report schedule
      reportSchedule = await reportScheduleService.updateReportSchedule(
        existingSchedule?._id?.toString() || '',
        {
          division: validatedData.division,
          scheduleDay: validatedData.scheduleDay,
          scheduleTime: validatedData.scheduleTime,
          userInfo: {
            updatedBy: req.user?.etherId || '',
          },
        }
      );
      message = 'Report schedule updated successfully!';
      statusCode = 200;
    } else {
      // Create new report schedule
      reportSchedule = await reportScheduleService.createReportSchedule({
        ...validatedData,
        userInfo: {
          name: req.user?.name,
          email: req.user?.email,
          createdBy: req.user?.etherId,
          updatedBy: req.user?.etherId,
        },
      });
    }

    // Always update/create the cron job (it handles updates internally)
    await reportScheduleAgenda.createOrUpdateReportScheduleJob(
      validatedData.school,
      validatedData.curriculum,
      validatedData.grade,
      validatedData.division,
      validatedData.scheduleDay,
      validatedData.scheduleTime
    );

    res.status(statusCode).json({
      success: true,
      message,
      data: reportSchedule,
    });
  },
  'report-schedule-controller.createReportSchedule'
);

export const updateReportSchedule = asyncHandler(
  async (req: Request, res: Response) => {
    validateObjectId(req.params.id);

    const updatedData =
      reportScheduleValidation.updateScheduleWeeklyReportSchema.parse(req.body);
    const reportSchedule = await reportScheduleService.updateReportSchedule(
      req.params.id,
      {
        ...updatedData,
        userInfo: {
          updatedBy: req.user?.etherId || '',
        },
      }
    );

    res.status(200).json({
      success: true,
      message: 'Report schedule updated successfully!',
      data: reportSchedule,
    });
  },
  'report-schedule-controller.updateReportSchedule'
);

export const deleteReportSchedule = asyncHandler(
  async (req: Request, res: Response) => {
    validateObjectId(req.params.id);

    await reportScheduleService.deleteReportSchedule(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Report schedule deleted successfully!',
    });
  },
  'report-schedule-controller.deleteReportSchedule'
);

export const checkConfig = asyncHandler(async (req: Request, res: Response) => {
  const { school, curriculum, grade } = req.query;

  if (!school || !curriculum || !grade) {
    throw new AppError('School, curriculum and grade are required!', 400);
  }

  const config = await reportScheduleService.checkConfig(
    school as string,
    curriculum as string,
    grade as string
  );

  const divisions = await easyPlanService.getDivisionsFromEasyPlan(
    grade as string,
    req.user.etherId
  );

  res.status(200).json({
    success: true,
    message: 'Config checked successfully!',
    data: {
      config,
      divisions,
    },
  });
}, 'report-schedule-controller.checkConfig');

export const getCompleteReport = asyncHandler(
  async (req: Request, res: Response) => {
    const { school, curriculum, grade, division, studentName } = req.query;

    if (!school || !curriculum || !grade || !division) {
      throw new AppError(
        'school, curriculum, grade, and division are required!',
        400
      );
    }

    const divisionParam = Array.isArray(division)
      ? division
      : typeof division === 'string'
        ? division.split(',').map(d => d.trim())
        : [division];

    const reports = await generateCompleteReport(
      school as string,
      curriculum as string,
      grade as string,
      divisionParam as string[]
    );

    if (!reports || reports.length === 0) {
      throw new AppError('No reports found for the given criteria.', 404);
    }

    let targetReports = reports;
    if (studentName) {
      targetReports = reports.filter(
        (report: { studentInfo: { name: string } }) =>
          report.studentInfo?.name
            ?.toLowerCase()
            .includes((studentName as string).toLowerCase())
      );
      if (targetReports.length === 0) {
        throw new AppError(`No report found for student: ${studentName}`, 404);
      }
    }

    // Ensure output directory exists for saving the zip locally
    const outputDir = path.join(process.cwd(), 'reports', 'output');
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    const zipPath = path.join(outputDir, 'student_reports.zip');

    // Prepare response headers for download
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="student_reports.zip"'
    );

    // Set up archive and streams (pipe to both response and file)
    const archive = archiver('zip', { zlib: { level: 9 } });
    const passThrough = new PassThrough();
    const fileStream = fs.createWriteStream(zipPath);

    archive.on('error', err => {
      throw err;
    });
    passThrough.on('error', err => {
      throw err;
    });
    fileStream.on('error', err => {
      throw err;
    });

    archive.pipe(passThrough);
    passThrough.pipe(res);
    passThrough.pipe(fileStream);

    for (const report of targetReports) {
      const pdfBuffer = await generatePDFFromReport(report);

      const studentNameForFile =
        report.studentInfo?.name?.replace(/[^a-zA-Z0-9]/g, '-') || 'report';
      const gradeForFile = report.studentInfo?.grade || grade || 'grade';
      const divisionForFile = Array.isArray(divisionParam)
        ? divisionParam.join('-')
        : divisionParam;
      const weekForFile =
        report.studentInfo?.week?.replace(/[^a-zA-Z0-9]/g, '-') || 'week';
      const fileName = `${studentNameForFile}_${gradeForFile}_${divisionForFile}_${weekForFile}_report.pdf`;

      await uploadStudentReportToS3({
        pdfBuffer,
        school: report.studentInfo?.school || (school as string),
        curriculum: report.studentInfo?.curriculum || (curriculum as string),
        grade: report.studentInfo?.grade || (grade as string),
        division: divisionParam as string[],
        week: report.studentInfo?.week || '',
        studentName: report.studentInfo?.name || '',
      });

      // Existing zip append
      archive.append(pdfBuffer, { name: fileName });
    }

    await archive.finalize();
  },
  'report-schedule-controller.getCompleteReport'
);
