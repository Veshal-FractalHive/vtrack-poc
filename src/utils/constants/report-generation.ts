export const REPORT_GENERATION_STATUS = {
  REPORT_GENERATION_STATUS_KEYS: {
    ON_TRACK: 'on-track',
    NEEDS_SUPPORT: 'needs-support',
    HIGH_PERFORMER: 'high-performer',
  },
  REPORT_GENERATION_STATUS_VALUE: {
    ON_TRACK: 'On Track',
    NEEDS_SUPPORT: 'Needs Support',
    HIGH_PERFORMER: 'High Performer',
  },
} as const;

export const HIGH_PERFORMER_STREAK_COUNT = 3;

export const HIGH_PERFORMER_OVERALL_AVERAGE = 75;

export const NEEDS_SUPPORT_STREAK_COUNT = 1;

export const NEEDS_SUPPORT_OVERALL_AVERAGE = 50;

export const ON_TRACK_STREAK_COUNT = 0;
