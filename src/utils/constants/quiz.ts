export const QUIZ_MODE = {
  QUICK_QUIZ: 'Quick Quiz',
  UNIT_TEST: 'Unit Test',
  PRACTICE_MODE: 'Practice Mode',
} as const;

export const QUIZ_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
} as const;

export const TARGET_PRACTICE_QUESTIONS = 200 as const;
export const PRACTICE_POOL_LEVELS = [1, 2, 3] as const;
export const PRACTICE_POOL_QUESTION_COUNT = 60 as const;
export const PRACTICE_SET_SIZE = 10 as const;
export const PRACTICE_PASS_THRESHOLD = 7 as const;
export const PRACTICE_MAX_SETS_PER_POOL = 6 as const;
export const PRACTICE_SET_COMPOSITION_BY_POOL = {
  1: { easy: 7, medium: 2, hard: 1 },
  2: { easy: 1, medium: 7, hard: 2 },
  3: { easy: 2, medium: 1, hard: 7 },
} as const;

export const QUIZ_STREAK_ACCURACY_THRESHOLD = 75 as const;
