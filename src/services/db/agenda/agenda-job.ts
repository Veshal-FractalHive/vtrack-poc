import { AgendaJob } from '../../../models/db/agenda-job-model.js';

export const findAllScheduleWeeklyReport = async () => {
  return await AgendaJob.find({
    name: 'schedule-weekly-report',
  })
    .select(
      '-__v -lockedAt -lastModifiedBy -lastRunAt -lastFinishedAt -failCount -failedAt -priority -_id -type -shouldSaveResult'
    )
    .lean();
};
