import { z } from 'zod';
import { DifficultyBreakup } from '../types/default-quiz-config-types.js';
import { AppError } from '../utils/AppError.js';
import { WEEKLY_REPORT_SCHEDULE_DAYS } from '../utils/constants/report-schedule.js';

export const difficultyBreakupSchema = z.object({
  easy: z.number().min(0),
  medium: z.number().min(0),
  hard: z.number().min(0),
});

export const getDefaultQuizConfigSchema = z.object({
  school: z.string().min(1),
  curriculum: z.string().min(1),
  grade: z.string().min(1),
  subject: z.string().min(1),
  division: z.string().min(1),
});

export const createDefaultQuizConfigSchema = z.object({
  school: z.string().min(1),
  curriculum: z.string().min(1),
  grade: z.string().min(1),
  subject: z.string().min(1),
  division: z.string().min(1),
  difficultyBreakup: difficultyBreakupSchema,
  maxQuestions: z.number().min(1),
});

export const updateDefaultQuizConfigSchema = z.object({
  difficultyBreakup: difficultyBreakupSchema,
  maxQuestions: z.number().min(1),
});

export const createScheduleWeeklyReportSchema = z.object({
  school: z.string().min(1),
  curriculum: z.string().min(1),
  grade: z.string().min(1),
  division: z.array(z.string().min(1)),
  scheduleDay: z.enum(Object.values(WEEKLY_REPORT_SCHEDULE_DAYS)),
  scheduleTime: z.string().min(1),
});

export const updateScheduleWeeklyReportSchema = z.object({
  division: z.array(z.string().min(1)),
  scheduleDay: z.enum(Object.values(WEEKLY_REPORT_SCHEDULE_DAYS)),
  scheduleTime: z.string().min(1),
});

export const isBreakUpValid = (difficultyBreakup: DifficultyBreakup) => {
  const total =
    difficultyBreakup.easy + difficultyBreakup.medium + difficultyBreakup.hard;
  if (total !== 100) {
    throw new AppError('Total must be 100', 400);
  }
  return true;
};
