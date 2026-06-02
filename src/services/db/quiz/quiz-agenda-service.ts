import agenda from '../../../agenda/index.js';
import logger from '../../../config/logger.js';
import moment from 'moment';

/**
 * Create or update agenda job for quiz publishing
 */
export const createOrUpdateQuizScheduleJob = async (
  quizId: string,
  startDate: Date,
  endDate?: Date
) => {
  try {
    // Cancel existing job if it exists
    await agenda.cancel({
      name: 'publish-quiz',
      'data.quizId': quizId,
    });

    // Only schedule if startDate is in the future
    if (moment(startDate).isAfter(moment())) {
      // Schedule the job to publish the quiz at startDate
      const job = agenda.create('publish-quiz', {
        quizId,
        startDate: startDate.toISOString(),
        endDate: endDate ? endDate.toISOString() : null,
      });

      // Schedule the job to run at the startDate
      job.schedule(startDate);

      await job.save();

      logger.info(
        `✅ Created/Updated agenda job for quiz ${quizId} - scheduled to publish at ${startDate.toISOString()}`
      );

      // If endDate is provided and in the future, schedule an end job
      if (endDate && moment(endDate).isAfter(moment())) {
        await agenda.cancel({
          name: 'unpublish-quiz',
          'data.quizId': quizId,
        });

        const endJob = agenda.create('unpublish-quiz', {
          quizId,
          endDate: endDate.toISOString(),
        });

        endJob.schedule(endDate);
        await endJob.save();

        logger.info(
          `✅ Created/Updated agenda job for quiz ${quizId} - scheduled to unpublish at ${endDate.toISOString()}`
        );
      }

      return job;
    } else {
      logger.warn(
        `⚠️ Start date ${startDate.toISOString()} is in the past for quiz ${quizId}, skipping job creation`
      );
      return null;
    }
  } catch (error) {
    logger.error(
      `Error creating/updating agenda job for quiz ${quizId}: ${error}`
    );
    throw error;
  }
};

/**
 * Delete agenda job for quiz
 */
export const deleteQuizScheduleJob = async (quizId: string) => {
  try {
    const publishResult = await agenda.cancel({
      name: 'publish-quiz',
      'data.quizId': quizId,
    });

    const unpublishResult = await agenda.cancel({
      name: 'unpublish-quiz',
      'data.quizId': quizId,
    });

    logger.info(
      `✅ Deleted agenda jobs for quiz ${quizId}. Cancelled ${publishResult} publish job(s) and ${unpublishResult} unpublish job(s)`
    );

    return { publishResult, unpublishResult };
  } catch (error) {
    logger.error(`Error deleting agenda job for quiz ${quizId}: ${error}`);
    throw error;
  }
};
