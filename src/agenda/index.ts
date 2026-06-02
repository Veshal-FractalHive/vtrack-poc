import moment from 'moment';
import logger from '../config/logger.js';
import agenda from './agenda-instance.js';
import './jobs.js';
import { AGENDA_JOB_NAME } from '../utils/constants/agenda.js';
// import '../services/schedule/agenda.js';
// TODO: resume question creation is not working, need to fix it

const gracefulShutdown = async () => {
  logger.info('Agenda graceful shutdown initiated');
  await agenda.stop();
  process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

export const startAgenda = async () => {
  await agenda.start();
  logger.info('Agenda started successfully');

  agenda.on('fail', async (err, job) => {
    logger.error(
      `❌ Job failed for quiz ${job.attrs.data.quizId}: ${err.message}`
    );
  });

  agenda.on('success', job => {
    logger.info(`✅ Job completed for quiz ${job.attrs.data.quizId}`);
  });

  agenda.on('start', job => {
    logger.info(`▶️  Job started for quiz ${job.attrs.data.quizId}`);
  });

  await agenda.cancel({
    nextRunAt: null,
    lastFinishedAt: {
      $lt: moment(moment.now() - 7 * 24 * 60 * 60 * 1000).toDate(),
    }, // 7 days old
  });

  // Stop per-class report jobs; only RUN_ALL_WEEKLY_REPORTS (Saturday 12am) runs
  const cancelled =
    (await agenda.cancel({ name: AGENDA_JOB_NAME.SCHEDULE_WEEKLY_REPORT })) ??
    0;
  if (cancelled > 0) {
    logger.info(`Cancelled ${cancelled} per-class report schedule job(s)`);
  }

  // Every midnight, update the quiz streak
  await agenda.every('0 0 * * *', AGENDA_JOB_NAME.QUIZ_STREAK_UPDATE);

  // Every Saturday 00:00 UTC: reports for students who attempted in the previous week
  await agenda.every('0 0 * * 6', AGENDA_JOB_NAME.RUN_ALL_WEEKLY_REPORTS);
};

export const checkAndResumeJobs = async () => {
  try {
    const jobs = await agenda.jobs({
      name: AGENDA_JOB_NAME.CREATE_PRACTICE_MODE_QUESTIONS,
      $or: [
        { lockedAt: { $exists: true, $ne: null } },
        { 'data.status': 'processing' },
      ],
    });

    if (jobs.length > 0) {
      logger.info(`🔄 Found ${jobs.length} jobs to resume`);

      for (const job of jobs) {
        job.attrs.lockedAt = undefined;
        job.attrs.nextRunAt = new Date();
        job.attrs.data.status = 'pending';
        await job.save();
      }

      logger.info('✅ All jobs unlocked and ready to resume');
    }
  } catch (error) {
    logger.error(`Error checking and resuming jobs: ${error}`);
  }
};

export default agenda;
