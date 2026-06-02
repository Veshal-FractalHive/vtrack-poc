import moment from 'moment';
import { z } from 'zod';

const dateRangeSchema = {
  startDate: z
    .string()
    .optional()
    .transform(val =>
      val ? moment.utc(val).startOf('day').toISOString() : undefined
    ),
  endDate: z
    .string()
    .optional()
    .transform(val =>
      val ? moment.utc(val).endOf('day').toISOString() : undefined
    ),
};

const stringArraySchema = z
  .union([z.array(z.string()), z.string().transform(s => (s ? [s] : []))])
  .optional()
  .default([]);

// Keep the key optional while trimming and converting empty strings to undefined.
const optionalTrimmedString = z
  .preprocess(val => {
    if (typeof val !== 'string') return val;
    const trimmed = val.trim();
    return trimmed ? trimmed : undefined;
  }, z.string().trim().min(1))
  .optional();

export const generateXlsxBodySchema = z.object({
  subject: z.string().min(1, 'subject is required'),
  isTeacherAnalysis: z.enum(['class', 'subject']).optional().default('class'),
  grade: z.string().optional(),
  division: z.string().optional(),
  ...dateRangeSchema,
});

export const analyticsFiltersBodySchema = z.object({
  ...dateRangeSchema,
  school: optionalTrimmedString,
  curriculum: optionalTrimmedString,
  grade: optionalTrimmedString,
  division: stringArraySchema,
  subjects: stringArraySchema,
  quizIds: stringArraySchema,
  modes: stringArraySchema,
  status: stringArraySchema,
  teacherEtherIds: stringArraySchema,
  studentEtherIds: stringArraySchema,
});

export type AnalyticsFiltersBody = z.infer<typeof analyticsFiltersBodySchema>;

/** Teacher-only filters (no school, curriculum, teacherEtherIds) */
export const teacherAnalyticsFiltersBodySchema = analyticsFiltersBodySchema
  .omit({
    school: true,
    curriculum: true,
    teacherEtherIds: true,
  })
  .extend({
    /** `class` = single class from body/user (default). `subject` = all classes/subjects the teacher teaches for core subjects. */
    teacherAnalysisMode: z
      .enum(['class', 'subject'])
      .optional()
      .default('class'),
  });

/** Student score trend body */
export const scoreTrendBodySchema = z.object({
  ...dateRangeSchema,
  grade: optionalTrimmedString,
  division: stringArraySchema,
  subjects: stringArraySchema,
  modes: stringArraySchema,
});

/** Student attempt rate + avg score body */
export const attemptRateBodySchema = z.object({
  ...dateRangeSchema,
  subjects: stringArraySchema,
  modes: stringArraySchema,
});

/** Student subject performance body */
export const studentSubjectPerformanceBodySchema = z.object({
  ...dateRangeSchema,
  subjects: stringArraySchema,
  modes: stringArraySchema,
  status: stringArraySchema,
  quizIds: stringArraySchema,
});

/** Query: quizId (required for score-distribution) */
export const scoreDistributionQuerySchema = z.object({
  quizId: z.string().min(1, 'quizId is required'),
  step: z.string().transform(Number).pipe(z.number().min(1).max(100)),
});

const queryCommaList = z
  .string()
  .optional()
  .transform(val =>
    val
      ? val
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      : []
  );

/** Express query: comma-separated string, repeated keys (`?a=1&a=2`), or missing → string[]. */
export const queryListSchema = z.preprocess((val: unknown) => {
  if (val === undefined || val === null || val === '') return [];
  if (Array.isArray(val)) {
    return val
      .flatMap(v => String(v).split(','))
      .map(s => s.trim())
      .filter(Boolean);
  }
  return String(val)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}, z.array(z.string()));

/**
 * Same filter dimensions as `POST .../subject-performance` / quiz-card (teacher analytics body), via query string.
 * Legacy `subject` is merged into `subjects` when `subjects` is empty.
 */
export const teacherTotalEnrolledAndQuizzesQuerySchema = z.object({
  ...dateRangeSchema,
  teacherAnalysisMode: z.enum(['class', 'subject']).optional(),
  grade: optionalTrimmedString,
  division: queryListSchema,
  subjects: queryListSchema,
  subject: z.string().optional(),
  studentEtherId: optionalTrimmedString,
  showPracticeMode: z.string().optional(),
  mode: z.string().optional(),
  modes: queryListSchema,
  status: queryListSchema,
  quizIds: queryListSchema,
  searchKey: z.string().optional(),
});

/**
 * Score-distribution with optional teacher class/subject scope (opt-in via `teacherAnalysisMode`).
 * Omit `teacherAnalysisMode` for legacy behaviour (any quiz by id).
 */
export const teacherScoreDistributionQuerySchema = z.object({
  quizId: z.string().min(1, 'quizId is required'),
  step: z.string().transform(Number).pipe(z.number().min(1).max(100)),
  teacherAnalysisMode: z.enum(['class', 'subject']).optional(),
  startDate: z
    .string()
    .optional()
    .transform(val =>
      val ? moment.utc(val).startOf('day').toISOString() : undefined
    ),
  endDate: z
    .string()
    .optional()
    .transform(val =>
      val ? moment.utc(val).endOf('day').toISOString() : undefined
    ),
  grade: optionalTrimmedString,
  division: queryCommaList,
  subjects: queryCommaList,
  modes: queryCommaList,
});

/** Query: threshold for high-risk students */
export const highRiskThresholdQuerySchema = z.object({
  threshold: z
    .string()
    .optional()
    .transform(val => (val ? Number(val) : 40))
    .pipe(z.number().min(0).max(100)),
});

/** Admin class performance overview body filters */
export const adminClassPerformanceOverviewBodySchema = z.object({
  ...dateRangeSchema,
  performance: z
    .array(z.enum(['Needs Attention', 'Average', 'Good']))
    .optional()
    .default([]),
  grades: z.array(z.string().trim().min(1)).optional().default([]),
  searchKey: z.string().trim().optional().default(''),
});
