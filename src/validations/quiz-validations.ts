import { z } from 'zod';
import { QUIZ_MODE, QUIZ_STATUS } from '../utils/constants/quiz.js';
import { LLM_MODELS } from '../utils/constants/model.js';

// Difficulty breakup validation
export const difficultyBreakupSchema = z.object({
  easy: z.number().min(0, 'Easy difficulty percentage is required'),
  medium: z.number().min(0, 'Medium difficulty percentage is required'),
  hard: z.number().min(0, 'Hard difficulty percentage is required'),
});

// Main quiz validation schema
export const createQuizSchema = z.object({
  mode: z
    .enum(Object.values(QUIZ_MODE))
    // .enum(['Quick Quiz', 'Unit Test', 'Practice Mode'])
    .refine(val => val !== undefined, { message: 'Quiz mode is required' }),

  referenceQuizId: z.string().nullable().optional(),

  details: z.object({
    topic: z.string().min(1, 'Topic is required'),
    title: z.string().min(1, 'Title is required'),
    duration: z.number().min(1, 'Duration must be at least 1 minute'),
  }),

  settings: z.object({
    questionCount: z.string().min(1, 'Question count is required'),
    difficultyPercentage: difficultyBreakupSchema,
  }),

  scheduleSettings: z
    .object({
      startDate: z.coerce
        .date()
        .refine(date => date instanceof Date, {
          message: 'Start date is required',
        })
        .optional(),
      endDate: z.coerce
        .date()
        .refine(date => date instanceof Date, {
          message: 'End date is required',
        })
        .optional(),
      allowRetake: z.boolean().optional().default(false),
    })
    .optional(),

  metaData: z.object({
    school: z.string().min(1, 'School is required'),
    curriculum: z.string().min(1, 'Curriculum is required'),
    grade: z.string().min(1, 'Grade is required'),
    division: z.string().min(1, 'Division is required'),
    subject: z.string().min(1, 'Subject is required'),
  }),

  materials: z.object({
    chapters: z.array(z.string().min(1, 'Chapter ID cannot be empty')),
    lessonPlans: z.array(z.string().min(1, 'Lesson plan ID cannot be empty')),
    resources: z
      .array(z.string().min(1, 'Resource URL cannot be empty'))
      .optional()
      .nullable(),
  }),

  userInfo: z.object({
    userId: z.string().min(1, 'User ID is required'),
    name: z.string().min(1, 'User name is required'),
    email: z.email('Invalid email format'),
    createdBy: z.string().min(1, 'Created by is required'),
    updatedBy: z.string().min(1, 'Updated by is required'),
  }),
  academicYear: z.object({
    from: z.string().min(1, 'Academic year from is required'),
    to: z.string().min(1, 'Academic year to is required'),
    id: z.string().nullable().optional(),
  }),

  sampleQuestions: z
    .array(
      z.object({
        'Question Type': z.string().min(1, 'Question type is required'),
        Question: z.string().min(1, 'Question is required'),
        Options: z.array(z.string().min(1, 'Option is required')),
        Answers: z.array(z.string().min(1, 'Answer is required')),
      })
    )
    .optional(),

  /** Teacher-added questions: persisted as real questions; AI fills the rest up to questionCount. */
  teacherAddedQuestions: z
    .array(
      z.object({
        'Question Type': z.string().min(1, 'Question type is required'),
        Question: z.string().min(1, 'Question is required'),
        Options: z.array(z.string().min(1, 'Option is required')),
        Answers: z.array(z.string().min(1, 'Answer is required')),
      })
    )
    .optional(),

  // LLM model configuration
  model: z.enum(Object.values(LLM_MODELS)),

  // resourceUrl: z.url('Resource URL is required').optional().nullable(),
});

export const schoolSchema = z.string().min(1);

export const updateQuizScheduleSettingsSchema = z
  .object({
    startDate: z.coerce
      .date()
      .refine(date => date instanceof Date, {
        message: 'Start date is required',
      })
      .optional(),
    endDate: z.coerce
      .date()
      .refine(date => date instanceof Date, {
        message: 'End date is required',
      })
      .optional(),
    allowRetake: z.boolean().optional().default(false),
    isPublished: z.boolean().optional().default(false),
    division: z
      .array(z.string().min(1, 'Division cannot be empty'))
      .min(1, 'At least one division is required'),
  })
  .refine(
    data => {
      const now = new Date();

      if (data.startDate) {
        const startDate = new Date(data.startDate);

        if (startDate <= now) {
          return false;
        }
      }
      return true;
    },
    {
      message: "Start date must be greater than today's date",
      path: ['startDate'],
    }
  )
  .refine(
    data => {
      // If both dates are provided, endDate must be greater than startDate
      if (data.startDate && data.endDate) {
        const startDate = new Date(data.startDate);
        const endDate = new Date(data.endDate);

        // Add 1 minute to startDate for comparison
        const minEndDate = new Date(startDate.getTime() + 60 * 1000); // 60 seconds = 1 minute

        if (endDate < minEndDate) {
          return false;
        }
      }

      return true;
    },
    {
      message: 'End date must be greater than start date by at least 1 minute',
      path: ['endDate'],
    }
  );

export const updateQuizStatusSchema = z.object({
  status: z.enum(Object.values(QUIZ_STATUS)),
  feedback: z.string().optional().nullable(),
});
