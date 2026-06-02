import agenda from '../../agenda/index.js';
import logger from '../../config/logger.js';
import { AGENDA_JOB_NAME } from '../../utils/constants/agenda.js';
import { WEEKLY_REPORT_SCHEDULE_DAYS } from '../../utils/constants/report-schedule.js';

/**
 * Convert day name to cron day of week (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
 */
const getDayOfWeek = (day: string): number => {
  const dayMap: Record<string, number> = {
    [WEEKLY_REPORT_SCHEDULE_DAYS.SUNDAY]: 0,
    [WEEKLY_REPORT_SCHEDULE_DAYS.MONDAY]: 1,
    [WEEKLY_REPORT_SCHEDULE_DAYS.TUESDAY]: 2,
    [WEEKLY_REPORT_SCHEDULE_DAYS.WEDNESDAY]: 3,
    [WEEKLY_REPORT_SCHEDULE_DAYS.THURSDAY]: 4,
    [WEEKLY_REPORT_SCHEDULE_DAYS.FRIDAY]: 5,
    [WEEKLY_REPORT_SCHEDULE_DAYS.SATURDAY]: 6,
  };
  return dayMap[day.toLowerCase()] ?? 1; // Default to Monday
};

/**
 * Generate a unique key for the combination
 */
const generateJobKey = (
  school: string,
  curriculum: string,
  grade: string,
  division: string[]
): string => {
  const sortedDivisions = [...division].sort().join(',');
  return `${school}_${curriculum}_${grade}_${sortedDivisions}`;
};

/**
 * Check if a cron job exists for the given combination
 */
export const checkReportScheduleJobExists = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string[]
): Promise<boolean> => {
  try {
    const jobKey = generateJobKey(school, curriculum, grade, division);
    const jobs = await agenda.jobs({
      name: AGENDA_JOB_NAME.SCHEDULE_WEEKLY_REPORT,
      'data.jobKey': jobKey,
    });
    return jobs.length > 0;
  } catch (error) {
    logger.error(`Error checking report schedule job existence: ${error}`);
    return false;
  }
};

/**
 * Create or update a recurring weekly cron job for report schedule
 */

export const createOrUpdateReportScheduleJob = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string[],
  scheduleDay: string,
  scheduleTime: string
) => {
  try {
    const jobKey = generateJobKey(school, curriculum, grade, division);

    // Check if job already exists
    const existingJobs = await agenda.jobs({
      name: AGENDA_JOB_NAME.SCHEDULE_WEEKLY_REPORT,
      'data.jobKey': jobKey,
    });

    // Cancel existing jobs for this combination
    if (existingJobs.length > 0) {
      await agenda.cancel({
        name: AGENDA_JOB_NAME.SCHEDULE_WEEKLY_REPORT,
        'data.jobKey': jobKey,
      });
      logger.info(
        `Cancelled ${existingJobs.length} existing job(s) for key: ${jobKey}`
      );
    }

    // Parse scheduleTime (expected format: "HH:MM:SS" or "HH:MM" or "HH.MM")
    const timeMatch = scheduleTime.match(/(\d{1,2})[:.](\d{2})(?::(\d{2}))?/);
    if (!timeMatch) {
      throw new Error(
        `Invalid scheduleTime format: ${scheduleTime}. Expected HH:MM or HH:MM:SS`
      );
    }

    const hour = parseInt(timeMatch[1], 10);
    const minute = parseInt(timeMatch[2], 10);

    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      throw new Error(`Invalid time: ${hour}:${minute}`);
    }

    // Get day of week (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
    const dayOfWeek = getDayOfWeek(scheduleDay);

    // Calculate the next occurrence
    const now = new Date();
    const nextRun = new Date(now);

    // Start with today's date at the target time
    nextRun.setUTCHours(hour, minute, 0, 0);

    // Get current day of week (0 = Sunday, 6 = Saturday)
    const currentDay = now.getUTCDay();
    let daysToAdd = dayOfWeek - currentDay;

    // Adjust daysToAdd if the target day is earlier in the week
    if (daysToAdd < 0) {
      daysToAdd += 7;
    }

    // Set the date to the target day of the week
    nextRun.setUTCDate(now.getUTCDate() + daysToAdd);

    // If the calculated run time is in the past (or exactly now), move to next week
    if (nextRun <= now) {
      nextRun.setUTCDate(nextRun.getUTCDate() + 7);
    }

    console.log('📅 Next run calculated:', {
      now: now.toISOString(),
      nextRun: nextRun.toISOString(),
      daysToAdd,
      scheduleDay,
      scheduleTime: `${hour}:${minute}`,
    });

    // Create the recurring job
    const job = agenda.create(AGENDA_JOB_NAME.SCHEDULE_WEEKLY_REPORT, {
      jobKey,
      school,
      curriculum,
      grade,
      division,
      scheduleDay,
      scheduleTime,
    });

    // Repeat every week
    job.repeatEvery('1 week', {
      timezone: 'UTC',
    });

    // Schedule the first run
    job.schedule(nextRun);

    await job.save();

    logger.info(
      `✅ Created/Updated weekly report schedule job for ${school}/${curriculum}/${grade}/${division.join(',')} - runs every ${scheduleDay} at ${scheduleTime} UTC. Next run: ${nextRun.toISOString()}`
    );

    return job;
  } catch (error) {
    logger.error(`Error creating/updating report schedule job: ${error}`);
    throw error;
  }
};
