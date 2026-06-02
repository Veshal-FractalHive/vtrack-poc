// src/agenda/jobs.ts
import { Job, JobPriority } from 'agenda';
import moment from 'moment';
import agenda from './agenda-instance.js';
import { AGENDA_JOB_NAME } from '../utils/constants/agenda.js';
import logger from '../config/logger.js';
import { createPracticeModeQuestionsJob } from '../services/schedule/jobs/create-practice-mode-questions.js';
import {
  scheduleWeeklyReportJob,
  runWeeklyReportsForStudentsWhoAttempted,
  type JobData as WeeklyReportJobData,
} from '../services/schedule/jobs/schedule-weekly-report.js';
import { resetStreaksForExpiredQuizzes } from '../services/streakService.js';
import { AppError } from '../utils/AppError.js';

// Create Practice Mode Questions
agenda.define(
  AGENDA_JOB_NAME.CREATE_PRACTICE_MODE_QUESTIONS,
  {
    shouldSaveResult: true,
    lockLifetime: 15 * 60 * 1000,
    priority: 5 as JobPriority,
    concurrency: 3,
  },
  async (job: Job) => {
    const startTime = moment.now();
    try {
      // Check if job should be cancelled before starting
      const jobData = await agenda.jobs({
        _id: job.attrs._id,
      });

      if (jobData.length === 0 || jobData[0].attrs.disabled) {
        logger.info(`Job ${job.attrs._id} was cancelled, skipping execution`);
        return;
      }

      job.attrs.data.status = 'processing';
      await job.save();

      const result = await createPracticeModeQuestionsJob({
        quizId: job.attrs.data.quizId,
        targetCount: job.attrs.data.targetCount,
        status: job.attrs.data.status,
      });

      job.attrs.result = { success: true, ...result };
      job.attrs.data.status = 'completed';
      await job.save();
    } catch (error: unknown) {
      const duration = moment.now() - startTime;

      // logger.error(`Error creating practice mode questions: ${error}`);
      // job.attrs.result = {
      //   success: false,
      //   message: error instanceof Error ? error.message : String(error),
      //   quizId: job.attrs.data.quizId,
      //   duration,
      // };
      // job.attrs.data.status = 'failed';
      // await job.save();
      // throw error;

      // If quiz not found error, don't treat it as a failure - quiz was likely deleted
      if (error instanceof AppError && error.statusCode === 404) {
        logger.info(`Quiz ${job.attrs.data.quizId} not found, job cancelled`);
        job.attrs.result = {
          success: false,
          message: 'Quiz was deleted, job cancelled',
          quizId: job.attrs.data.quizId,
          duration,
        };
        job.attrs.data.status = 'cancelled';
        await job.save();
        return;
      }

      logger.error(`Error creating practice mode questions: ${error}`);
      job.attrs.result = {
        success: false,
        message: error instanceof Error ? error.message : String(error),
        quizId: job.attrs.data.quizId,
        duration,
      };
      job.attrs.data.status = 'failed';
      await job.save();
      throw error;
    }
  }
);

// Weekly Report
agenda.define(
  AGENDA_JOB_NAME.SCHEDULE_WEEKLY_REPORT,
  { shouldSaveResult: true, lockLifetime: 15 * 60 * 1000, priority: 10 },
  async (job: Job) => {
    try {
      job.attrs.data.status = 'processing';
      await job.save();

      const result = await scheduleWeeklyReportJob(
        job.attrs.data as WeeklyReportJobData
      );

      job.attrs.result = { success: true, ...result };
      job.attrs.data.status = 'success';
      await job.save();
    } catch (err: unknown) {
      job.attrs.result = {
        success: false,
        message: err instanceof Error ? err.message : String(err),
      };
      job.attrs.data.status = 'failed';
      await job.save();
      throw err;
    }
  }
);

agenda.define(AGENDA_JOB_NAME.QUIZ_STREAK_UPDATE, async () => {
  try {
    await resetStreaksForExpiredQuizzes();
    logger.info('Quiz streak updated successfully');
  } catch (error) {
    logger.error(`Error updating quiz streak: ${error}`);
    throw new Error(`Error updating quiz streak: ${error}`);
  }
});

/**
 * Fixed schedule: every Saturday 00:00 UTC. Generates reports only for students who
 * attempted a quiz in the previous week (school-wide). Does not use ReportSchedule.
 */
agenda.define(
  AGENDA_JOB_NAME.RUN_ALL_WEEKLY_REPORTS,
  { shouldSaveResult: true, lockLifetime: 60 * 60 * 1000, priority: 10 },
  async (job: Job) => {
    const result = await runWeeklyReportsForStudentsWhoAttempted();
    job.attrs.result = result;
    await job.save();
  }
);
