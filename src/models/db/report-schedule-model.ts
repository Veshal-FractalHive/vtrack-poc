import mongoose from 'mongoose';
import * as reportScheduleConstants from '../../utils/constants/report-schedule.js';
import userInfoSchema from '../helpers/user-info.js';

const reportScheduleSchema = new mongoose.Schema(
  {
    school: { type: String, required: true },
    curriculum: { type: String, required: true },
    grade: { type: String, required: true },
    division: { type: [String], required: true },
    scheduleDay: {
      type: String,
      required: true,
      enum: Object.values(reportScheduleConstants.WEEKLY_REPORT_SCHEDULE_DAYS),
    },
    scheduleTime: { type: String, required: true },
    status: {
      type: String,
      enum: Object.values(reportScheduleConstants.REPORT_STATUS),
      default: reportScheduleConstants.REPORT_STATUS.DID_NOT_STARTED,
    },
    userInfo: { type: userInfoSchema, required: true },
  },
  { timestamps: true }
);

// Compound index for school and grade queries
reportScheduleSchema.index({
  school: 1,
  grade: 1,
});

// Index for status filtering
reportScheduleSchema.index({
  school: 1,
  status: 1,
});

// Compound index for config checks
reportScheduleSchema.index({
  school: 1,
  curriculum: 1,
  grade: 1,
});

export default mongoose.model('ReportSchedule', reportScheduleSchema);
