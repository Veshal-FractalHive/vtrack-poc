import {
  QUESTION_TYPES,
  DIFFICULTY_LEVELS,
  DEFAULT_DIFFICULTY_PERCENTAGE,
  DEFAULT_QUESTION_COUNT,
} from '../../modules/question-generation/constants.js';

export {
  QUESTION_TYPES,
  DIFFICULTY_LEVELS,
  DEFAULT_DIFFICULTY_PERCENTAGE,
  DEFAULT_QUESTION_COUNT,
};

export const STUDENT_ATTEMPT_STATUS = {
  NOT_STARTED: 'not-started',
  IN_PROGRESS: 'in-progress',
  COMPLETED: 'completed',
  ABANDONED: 'abandoned',
  EXPIRED: 'expired',
} as const;
