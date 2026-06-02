import { Request, Response } from 'express';
import * as quizService from '../services/db/quiz/quiz-service.js';
import * as questionService from '../services/db/questions/questions-service.js';
import { validateObjectId } from '../validations/helpers/objectId-validation.js';
import { updateQuizStatusSchema } from '../validations/quiz-validations.js';
import { PaginationInfo } from '../types/express.js';
import { asyncHandler } from '../utils/async-handler.js';
import { QUIZ_MODE } from '../utils/constants/quiz.js';

export const getQuizReview = asyncHandler(
  async (req: Request, res: Response) => {
    const { school } = req.user;
    const { subject, curriculum, grade } = req.query;
    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;
    const subjectValue = subject as string;
    const curriculumValue = curriculum as string;
    const gradeValue = grade as string;
    const academicYear = req.user.academicYear;
    const schoolArray = Array.isArray(school) ? school : [school];
    const filter: Record<string, unknown> = {};

    if (subjectValue) {
      filter['metaData.subject'] = subjectValue;
    }

    if (curriculumValue) {
      filter['metaData.curriculum'] = curriculumValue;
    }

    if (gradeValue) {
      filter['metaData.grade'] = gradeValue;
    }

    filter['mode'] = { $nin: [QUIZ_MODE.PRACTICE_MODE] };
    filter['scheduleSettings.isPublished'] = true;

    //const { academicYear } = req.user;
    if (academicYear?.from) {
      filter['academicYear.from'] = academicYear.from;
    }
    if (academicYear?.to) {
      filter['academicYear.to'] = academicYear.to;
    }

    const result = await quizService.getAllQuizzesBySchool(
      schoolArray,
      page,
      limit,
      sortOrder,
      filter,
      sortField,
      academicYear
    );

    res.status(200).json({
      success: true,
      message: 'Quiz review fetched successfully!',
      data: {
        quizzes: result.quizzes,
        pagination: {
          currentPage: result.currentPage,
          totalPages: result.totalPages,
          totalCount: result.totalCount,
          limit: result.limit,
        },
      },
    });
  },
  'quiz-review-controller.getQuizReview'
);

export const getQuizById = asyncHandler(async (req: Request, res: Response) => {
  const { quizId } = req.params;
  validateObjectId(quizId);

  const quiz = await quizService.getQuizById(quizId);
  const questions = await questionService.getQuestionsByQuizId(quizId);

  res.status(200).json({
    success: true,
    message: 'Quiz review fetched successfully!',
    data: {
      quiz,
      questions,
    },
  });
}, 'quiz-review-controller.getQuizById');

export const updateQuizStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);

    const quizStatus = updateQuizStatusSchema.parse(req.body);

    const quiz = await quizService.updateQuizStatus(quizId, {
      status: quizStatus.status,
      feedback: quizStatus.feedback ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'Quiz status updated successfully!',
      data: quiz,
    });
  },
  'quiz-review-controller.updateQuizStatus'
);
