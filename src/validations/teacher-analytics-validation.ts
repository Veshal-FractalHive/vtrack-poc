import moment from 'moment';
import { z } from 'zod';

const commonValidationSchema = z.object({
  startDate: z
    .string()
    .optional()
    .transform(val =>
      val ? moment.utc(val).startOf('day').toISOString() : undefined
    ),
  // .default(moment().subtract(7, 'days').startOf('day').toISOString()),
  endDate: z
    .string()
    .optional()
    .transform(val =>
      val ? moment.utc(val).endOf('day').toISOString() : undefined
    ),
  // .default(moment().endOf('day').toISOString()),
  subject: z.string().optional(),
  grade: z.string().optional(),
  division: z.string().optional(),
});
export const EnrolledStudentsAndTotalQuizzesTypeSchema = commonValidationSchema;

export const StudentPerformanceTypeSchema = z.object({
  ...commonValidationSchema.shape,
  quizId: z.string().optional(),
  studentName: z.string().optional(),
  export: z.string().optional(),
  showPracticeMode: z.string().optional(),
  teacherAnalysisMode: z.string().optional(),
});

export const SubjectWiseTotalAverageScoreTypeSchema = commonValidationSchema;

export const TotalTimeSpentByQuizTypeSchema = commonValidationSchema;

export const StudentQuizsOverviewTypeSchema = z.object({
  ...commonValidationSchema.shape,
  quizTitle: z.string().optional(),
  studentEtherId: z.string().optional(),
  grade: z.string().optional(),
  division: z.string().optional(),
  export: z.string().optional(),
  showPracticeMode: z.string().optional(),
});

export const QuizOverviewWithStudentIDTypeSchema = z.object({
  studentEtherId: z.string(),
  quizId: z.string(),
});

export const generateXlsxBodySchema = z.object({
  metrics: z
    .object({
      subjectAvgScore: z.number().optional(),
      totalStudents: z.number().optional(),
      totalQuizzes: z.number().optional(),
      timeSpent: z.number().optional(),
    })
    .optional(),
  topPerformersAndBottomPerformers: z
    .object({
      topPerformers: z
        .array(
          z.object({
            etherId: z.string(),
            name: z.string(),
            avgScore: z.number(),
          })
        )
        .optional(),
      bottomPerformers: z
        .array(
          z.object({
            etherId: z.string(),
            name: z.string(),
            avgScore: z.number(),
          })
        )
        .optional(),
    })
    .optional(),
  timeAnalysis: z
    .object({
      timeAnalysis: z
        .array(
          z.object({
            timeSpent: z.number().optional(),
            avgTimeSpent: z.number().optional(),
          })
        )
        .optional(),
    })
    .optional(),
  /** Aligns with teacher analytics query; when `subject`, scope is limited to classes where this teacher teaches the selected subject(s). */
  teacherAnalysisMode: z.enum(['class', 'subject']).optional(),
  ...commonValidationSchema.shape,
});
