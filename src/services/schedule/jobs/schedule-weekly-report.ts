import moment from 'moment';
import logger from '../../../config/logger.js';
import { generateCompleteReport } from '../../../services/db/report-schedule/report-generation.js';
import { generateReportsForStudentsInClass } from '../../../services/db/report-schedule/report-generation.js';
import { generatePDFFromReport } from '../../../services/external/report-generation/pdf-report-service.js';
import { uploadStudentReportToS3 } from '../../../services/external/s3/upload-file.js';
import { createGeneratedReport } from '../../../services/db/report-schedule/generated-report-service.js';
import {
  getDistinctClassesWithAttemptsInWeek,
  getUniqueStudentsWhoAttemptedInWeek,
} from '../../../services/db/student-attempts/student-attempts.js';

export type JobData = {
  status?: string;
  school: string;
  curriculum: string;
  grade: string;
  division: string[];
  jobKey?: string;
  scheduleDay?: string;
  scheduleTime?: string;
};

export async function scheduleWeeklyReportJob(jobData: JobData) {
  try {
    const { school, curriculum, grade, division } = jobData;

    logger.info(
      `Starting weekly report generation for ${school}/${curriculum}/${grade}/${division.join(',')}`
    );

    // Generate complete reports
    const reports = await generateCompleteReport(
      school,
      curriculum,
      grade,
      division
    );

    if (!reports || reports.length === 0) {
      logger.warn(
        `No reports found for ${school}/${curriculum}/${grade}/${division.join(',')}`
      );
      return {
        message: 'No reports found for the given criteria.',
        reportsGenerated: 0,
      };
    }

    // Generate PDFs and upload to S3 for each report
    let successCount = 0;
    let errorCount = 0;

    for (const report of reports) {
      try {
        const pdfBuffer = await generatePDFFromReport(report);

        const studentNameForFile =
          report.studentInfo?.name?.replace(/[^a-zA-Z0-9]/g, '-') || 'report';
        const gradeForFile = report.studentInfo?.grade || grade || 'grade';
        const divisionForFile = Array.isArray(division)
          ? division.join('-')
          : division;
        const weekForFile =
          report.studentInfo?.week?.replace(/[^a-zA-Z0-9]/g, '-') || 'week';
        const fileName = `${studentNameForFile}_${gradeForFile}_${divisionForFile}_${weekForFile}_report.pdf`;
        logger.info(fileName);

        const s3Key = await uploadStudentReportToS3({
          pdfBuffer,
          school: report.studentInfo?.school || school,
          curriculum: report.studentInfo?.curriculum || curriculum,
          grade: report.studentInfo?.grade || grade,
          division: division,
          week: report.studentInfo?.week || '',
          studentName: report.studentInfo?.name || '',
        });

        await createGeneratedReport({
          school: report.studentInfo?.school || school,
          curriculum: report.studentInfo?.curriculum || curriculum,
          grade: report.studentInfo?.grade || grade,
          division,
          etherId: report.studentInfo?.etherId || '',
          studentName: report.studentInfo?.name || '',
          s3Key,
          week: report.studentInfo?.week || '',
        });

        successCount++;
        logger.info(
          `Successfully generated and uploaded report for ${report.studentInfo?.name || 'unknown student'}`
        );
      } catch (error) {
        errorCount++;
        logger.error(
          `Error generating report for ${report.studentInfo?.name || 'unknown student'}: ${error}`
        );
      }
    }

    logger.info(
      `Weekly report generation completed: ${successCount} successful, ${errorCount} failed out of ${reports.length} total reports`
    );

    return {
      message: 'Weekly report generation completed successfully!',
      reportsGenerated: successCount,
      reportsFailed: errorCount,
      totalReports: reports.length,
    };
  } catch (error) {
    logger.error(`Error in scheduleWeeklyReportJob: ${error}`);
    throw error;
  }
}

/**
 * Previous week Monday 00:00 and Sunday 23:59 UTC (for report week when job runs Saturday 00:00).
 */
function getPreviousWeekRange(): { weekStart: Date; weekEnd: Date } {
  const prevWeekMonday = moment()
    .utc()
    .subtract(7, 'days')
    .startOf('week')
    .add(1, 'day')
    .startOf('day');
  const weekEnd = prevWeekMonday.clone().add(6, 'days').endOf('day');
  return { weekStart: prevWeekMonday.toDate(), weekEnd: weekEnd.toDate() };
}

export type RunWeeklyReportsForAttemptsResult = {
  classesProcessed: number;
  totalReportsGenerated: number;
  errors?: string[];
  /** Raw report objects when run with jsonOnly (no PDF/S3). */
  reports?: any[];
};

export type RunWeeklyReportsOptions = {
  weekStart: Date;
  weekEnd: Date;
  /** If true, skip PDF generation and S3/DB; return report payloads in result.reports. */
  jsonOnly?: boolean;
  /** Optional override for generated report timestamp (script/manual runs). */
  generatedAt?: Date;
};

/**
 * Run report generation for all students who attempted a quiz in the given week (or previous week if no options).
 * School-wide (or for one school if REPORT_SCHOOL env is set). Does not use ReportSchedule.
 */
export async function runWeeklyReportsForStudentsWhoAttempted(
  options?: RunWeeklyReportsOptions
): Promise<RunWeeklyReportsForAttemptsResult> {
  const { weekStart, weekEnd } = options ?? getPreviousWeekRange();
  const generatedAtOverride = options?.generatedAt;
  const school = process.env.REPORT_SCHOOL;

  logger.info(
    `[Run weekly reports from attempts] Week ${weekStart.toISOString()} - ${weekEnd.toISOString()}${school ? `, school: ${school}` : ', all schools'}`
  );

  const classes = await getDistinctClassesWithAttemptsInWeek(
    weekStart,
    weekEnd,
    school
  );

  if (classes.length === 0) {
    logger.info(
      '[Run weekly reports from attempts] No classes with attempts in week, skipping'
    );
    return { classesProcessed: 0, totalReportsGenerated: 0 };
  }

  let totalGenerated = 0;
  const errors: string[] = [];
  const allReports: any[] = [];
  const jsonOnly = options?.jsonOnly === true;

  for (const row of classes) {
    const division = row.division;
    try {
      const students = await getUniqueStudentsWhoAttemptedInWeek(
        row.school,
        row.curriculum,
        row.grade,
        division,
        weekStart,
        weekEnd
      );

      if (!students.length) continue;

      const reports = await generateReportsForStudentsInClass(
        row.school,
        row.curriculum,
        row.grade,
        division,
        students
      );

      if (jsonOnly) {
        allReports.push(...reports);
        totalGenerated += reports.length;
        continue;
      }

      for (const report of reports) {
        try {
          const pdfBuffer = await generatePDFFromReport(report);
          const gradeForFile =
            report.studentInfo?.grade || row.grade || 'grade';
          const divisionForFile = division.join('-');
          const weekForFile =
            report.studentInfo?.week?.replace(/[^a-zA-Z0-9]/g, '-') || 'week';
          const studentNameForFile =
            report.studentInfo?.name?.replace(/[^a-zA-Z0-9]/g, '-') || 'report';
          const fileName = `${studentNameForFile}_${gradeForFile}_${divisionForFile}_${weekForFile}_report.pdf`;

          const s3Key = await uploadStudentReportToS3({
            pdfBuffer,
            school: report.studentInfo?.school || row.school,
            curriculum: report.studentInfo?.curriculum || row.curriculum,
            grade: report.studentInfo?.grade || row.grade,
            division,
            week: report.studentInfo?.week || '',
            studentName: report.studentInfo?.name || '',
          });

          await createGeneratedReport({
            school: report.studentInfo?.school || row.school,
            curriculum: report.studentInfo?.curriculum || row.curriculum,
            grade: report.studentInfo?.grade || row.grade,
            division,
            etherId: report.studentInfo?.etherId || '',
            studentName: report.studentInfo?.name || '',
            s3Key,
            week: report.studentInfo?.week || '',
            ...(generatedAtOverride && { generatedAt: generatedAtOverride }),
          });
          totalGenerated++;
        } catch (err) {
          const msg = `${row.school}/${row.curriculum}/${row.grade}/${division.join(',')} ${report.studentInfo?.name || report.studentInfo?.etherId}: ${err instanceof Error ? err.message : String(err)}`;
          errors.push(msg);
          logger.error(`[Run weekly reports from attempts] ${msg}`);
        }
      }
    } catch (err) {
      const msg = `${row.school}/${row.curriculum}/${row.grade}/${row.division.join(',')}: ${err instanceof Error ? err.message : String(err)}`;
      errors.push(msg);
      logger.error(`[Run weekly reports from attempts] ${msg}`);
    }
  }

  logger.info(
    `[Run weekly reports from attempts] Done. Classes: ${classes.length}, reports generated: ${totalGenerated}${errors.length > 0 ? `, errors: ${errors.length}` : ''}`
  );

  return {
    classesProcessed: classes.length,
    totalReportsGenerated: totalGenerated,
    ...(errors.length > 0 && { errors }),
    ...(jsonOnly && { reports: allReports }),
  };
}
