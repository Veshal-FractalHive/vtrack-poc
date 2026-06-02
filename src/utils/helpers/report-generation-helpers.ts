import moment from 'moment';
import {
  HIGH_PERFORMER_STREAK_COUNT,
  REPORT_GENERATION_STATUS,
  HIGH_PERFORMER_OVERALL_AVERAGE,
  NEEDS_SUPPORT_STREAK_COUNT,
  NEEDS_SUPPORT_OVERALL_AVERAGE,
  ON_TRACK_STREAK_COUNT,
} from '../constants/report-generation.js';

export const getCurrentWeekRange = (): string => {
  const startOfWeek = moment().startOf('week').add(1, 'day');
  const endOfWeek = moment().endOf('week').add(1, 'day');
  return `${startOfWeek.format('MMM DD, YYYY')} - ${endOfWeek.format('MMM DD, YYYY')}`;
};

export const getStudentPerformanceStatus = (
  currentStreakCount: number,
  overallAverage: number
): { [key: string]: string } => {
  if (
    currentStreakCount >= HIGH_PERFORMER_STREAK_COUNT &&
    overallAverage >= HIGH_PERFORMER_OVERALL_AVERAGE
  ) {
    return {
      [REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_KEYS.HIGH_PERFORMER]:
        REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_VALUE.HIGH_PERFORMER,
    };
  }

  if (
    currentStreakCount < NEEDS_SUPPORT_STREAK_COUNT ||
    overallAverage < NEEDS_SUPPORT_OVERALL_AVERAGE
  ) {
    return {
      [REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_KEYS.NEEDS_SUPPORT]:
        REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_VALUE.NEEDS_SUPPORT,
    };
  }

  return {
    [REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_KEYS.ON_TRACK]:
      REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_VALUE.ON_TRACK,
  };
};

export const calculatePerformanceChange = (
  currentWeek: number,
  lastWeek: number
): { status: string; score: number; percentage: string } => {
  const change = currentWeek - lastWeek;
  const statusValues = REPORT_GENERATION_STATUS.REPORT_GENERATION_STATUS_VALUE;
  let status:
    | typeof statusValues.ON_TRACK
    | typeof statusValues.NEEDS_SUPPORT
    | typeof statusValues.HIGH_PERFORMER = statusValues.ON_TRACK;

  // If both weeks have 0% (no activity), show "Needs Support"
  if (currentWeek === 0 && lastWeek === 0) {
    status = statusValues.NEEDS_SUPPORT;
  } else if (change === ON_TRACK_STREAK_COUNT) {
    status = statusValues.ON_TRACK;
  } else if (change > ON_TRACK_STREAK_COUNT) {
    status = statusValues.HIGH_PERFORMER;
  } else {
    status = statusValues.NEEDS_SUPPORT;
  }

  return {
    status,
    score: change,
    percentage:
      lastWeek !== 0 ? Math.abs((change / lastWeek) * 100).toFixed(2) : '0.00',
  };
};
