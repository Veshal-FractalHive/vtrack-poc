import { Request, Response } from 'express';
import z from 'zod';
import * as quizValidation from '../validations/quiz-validations.js';
import * as quizService from '../services/db/quiz/quiz-service.js';
import * as QuestionGenerator from '../modules/question-generation/index.js';
import * as questionService from '../services/db/questions/questions-service.js';
import logger from '../config/logger.js';
import * as questionCreationTypes from '../modules/question-generation/types.js';
import { validateObjectId } from '../validations/helpers/objectId-validation.js';
import { STUDENT_ATTEMPT_STATUS } from '../utils/constants/question.js';
import * as studentAttemptService from '../services/db/student-attempts/student-attempts.js';
import { AppError } from '../utils/AppError.js';
import agenda from '../agenda/index.js';
import * as streakService from '../services/db/streak/streak-service.js';
import * as QUIZ_CONSTANTS from '../utils/constants/quiz.js';
import { PaginationInfo } from '../types/express.js';
import { AGENDA_JOB_NAME } from '../utils/constants/agenda.js';
import { asyncHandler } from '../utils/async-handler.js';
import { parseTextFromS3PDF } from '../services/external/s3/pdf-parser.js';
import { getLLMConfigFromModelName } from '../services/external/llm/model.js';
import * as defaultQuizConfigService from '../services/db/default-config/default-quiz-config-service.js';
import {
  persistTeacherQuestions,
  type TeacherQuestionInput,
} from '../modules/question-generation/teacher-questions.js';

/** Fisher-Yates shuffle. Returns a new shuffled array. */
function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Mutates questions in place: for match_the_following, shuffles questionObject.rightColumn for display. */
function shuffleRightColumnForMatchTheFollowing(questions: any[]): void {
  for (const q of questions) {
    if (
      q.type === 'match_the_following' &&
      q.questionObject?.rightColumn?.length > 0
    ) {
      q.questionObject.rightColumn = shuffleArray(q.questionObject.rightColumn);
    }
  }
}

export const getStudentQuizByAccademicYear = asyncHandler(
  async (req: Request, res: Response) => {
    const filter: {
      'metaData.subject'?: string;
      mode?: string;
      'scheduleSettings.isPublished'?: boolean;
      status?: string;
    } = {};
    const { subject, mode } = req.params;
    const { academicYear, school, curriculum, grade, division } = req.user;

    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;

    if (!curriculum || !grade || !division) {
      throw new AppError(
        'Student information (curriculum, grade, division) is required',
        400
      );
    }

    if (subject) {
      filter['metaData.subject'] = subject;
    }

    if (mode) {
      filter['mode'] = mode;
    }

    filter['scheduleSettings.isPublished'] = true;
    filter['status'] = QUIZ_CONSTANTS.QUIZ_STATUS.APPROVED as string;

    const result = await quizService.getStudentQuizByAccademicYear(
      academicYear,
      school,
      curriculum,
      grade,
      division,
      filter,
      page,
      limit,
      sortField,
      sortOrder
    );

    res.status(200).json({
      success: true,
      message: 'Quizzes fetched successfully!',
      data: result.quizzes,
      pagination: {
        currentPage: result.currentPage,
        totalPages: result.totalPages,
        totalCount: result.totalCount,
        limit: result.limit,
      },
    });
  },
  'quiz-controller.getStudentQuizByAccademicYear'
);

/**
 * This api is used in student dashboard page, student result page
 * This api has filter for subject and mode.
 */
export const getStudenQuizByStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { academicYear, school, curriculum, grade, division, etherId } =
      req.user;

    const { screen, subject, mode } = req.query;

    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;

    if (!curriculum || !grade || !division) {
      throw new AppError(
        'Student information (curriculum, grade, division) is required',
        400
      );
    }

    const quizFilter: Record<string, unknown> = {
      'scheduleSettings.isPublished': true,
      status: QUIZ_CONSTANTS.QUIZ_STATUS.APPROVED as string,
    };

    if (mode) quizFilter.mode = mode as string;

    if (subject) quizFilter['metaData.subject'] = subject as string;

    const studentAttemptFilter: Record<string, unknown> = {};

    if (screen === 'result') {
      studentAttemptFilter['studentInfo.etherId'] = etherId;
      studentAttemptFilter['studentInfo.school'] = school;
      studentAttemptFilter['studentInfo.curriculum'] = curriculum;
      studentAttemptFilter['studentInfo.grade'] = grade;
      studentAttemptFilter['studentInfo.division'] = division;
      studentAttemptFilter.status = {
        $in: [STUDENT_ATTEMPT_STATUS.COMPLETED, STUDENT_ATTEMPT_STATUS.EXPIRED],
      };
    } else if (screen === 'dashboard') {
      studentAttemptFilter['studentInfo.etherId'] = etherId;
      if (mode === 'Practice Mode') {
        studentAttemptFilter.status = {
          $nin: [
            STUDENT_ATTEMPT_STATUS.COMPLETED,
            STUDENT_ATTEMPT_STATUS.EXPIRED,
          ],
        };
      } else {
        studentAttemptFilter.status = {
          $nin: [
            STUDENT_ATTEMPT_STATUS.COMPLETED,
            STUDENT_ATTEMPT_STATUS.EXPIRED,
          ],
        };
      }
    } else {
      throw new AppError(
        'Invalid screen. Must be "result" or "dashboard"',
        400
      );
    }

    const result = await quizService.getStudentQuizByStatus(
      academicYear,
      school,
      curriculum,
      grade,
      division,
      etherId,
      screen,
      quizFilter,
      studentAttemptFilter,
      page,
      limit,
      sortField,
      sortOrder
    );

    res.status(200).json({
      success: true,
      message: 'Quizzes fetched successfully!',
      data: result.quizzes,
      pagination: {
        currentPage: result.currentPage,
        totalPages: result.totalPages,
        totalCount: result.totalCount,
        limit: result.limit,
      },
    });
  },
  'quiz-controller.getStudentNotAttemptedQuiz'
);

export const getExpiredQuizzesForStudent = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId, school, curriculum, grade, division } = req.user;
    const { subject, mode } = req.query;
    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;

    if (!curriculum || !grade || !division) {
      throw new AppError(
        'Student information (curriculum, grade, division) is required',
        400
      );
    }

    const expiredQuizzes = await quizService.getExpiredQuizzesForStudent(
      etherId,
      school,
      curriculum,
      grade,
      division,
      (subject as string) || '',
      (mode as string) || '',
      page,
      limit,
      sortField,
      sortOrder
    );
    res.status(200).json({
      success: true,
      message: 'Expired quizzes fetched successfully!',
      data: expiredQuizzes,
    });
  },
  'quiz-controller.getExpiredQuizzesForStudent'
);

export const getStudentQuizSummary = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId, school, curriculum, grade, division } = req.user;

    if (!curriculum || !grade || !division) {
      throw new AppError(
        'Student information (curriculum, grade, division) is required',
        400
      );
    }

    const studentQuizSummary = await quizService.getStudentQuizSummaryByEtherId(
      etherId,
      school,
      curriculum,
      grade,
      division
    );
    res.status(200).json({
      success: true,
      message: 'Student quiz summary fetched successfully!',
      data: studentQuizSummary,
    });
  },
  'quiz-controller.getStudentQuizSummary'
);

export const getStudentQuizHoursSpent = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;

    const studentQuizHoursSpent =
      await studentAttemptService.getStudentQuizHoursSpentByEtherId(etherId);

    res.status(200).json({
      success: true,
      message: 'Student quiz hours spent fetched successfully!',
      data: studentQuizHoursSpent,
    });
  },
  'quiz-controller.getStudentQuizHoursSpent'
);

export const updatePracticeModeQuiz = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    const { etherId, school, curriculum, grade, division } = req.user;

    validateObjectId(quizId);

    if (!curriculum || !grade || !division) {
      throw new AppError(
        'Student information (curriculum, grade, division) is required',
        400
      );
    }
    const updatedStudentAttempt =
      await studentAttemptService.updateStudentAttemptCount(
        quizId,
        etherId,
        school,
        curriculum,
        grade,
        division
      );

    res.status(200).json({
      success: true,
      message: 'Practice mode quiz updated successfully!',
      data: updatedStudentAttempt,
    });
  },
  'quiz-controller.updatePracticeModeQuiz'
);

export const updateStudentAttemptQuizStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);
    const { status, mode } = req.body;

    const studentAttempt =
      await studentAttemptService.updateStudentAttemptStatus(
        quizId,
        req.user.etherId,
        status
      );

    if (
      (mode === QUIZ_CONSTANTS.QUIZ_MODE.UNIT_TEST ||
        mode === QUIZ_CONSTANTS.QUIZ_MODE.QUICK_QUIZ) &&
      status === STUDENT_ATTEMPT_STATUS.COMPLETED
    ) {
      if (!req.user.curriculum || !req.user.grade || !req.user.division) {
        throw new AppError(
          'Student information (curriculum, grade, division) is required',
          400
        );
      }

      const studentInfo = {
        etherId: req.user.etherId,
        name: req.user.name,
        email: req.user.email,
        school: req.user.school,
        curriculum: req.user.curriculum,
        grade: req.user.grade,
        division: req.user.division,
      };

      try {
        const streakCalculation =
          await streakService.calculateQuizStreakTimeBased(
            req.user.etherId,
            req.user.school,
            req.user.curriculum,
            req.user.grade,
            req.user.division,
            req.user.academicYear,
            quizId,
            QUIZ_CONSTANTS.QUIZ_STREAK_ACCURACY_THRESHOLD as number
          );

        const accuracyStreakCalculation =
          await streakService.calculateQuizStreakTimeBased(
            req.user.etherId,
            req.user.school,
            req.user.curriculum,
            req.user.grade,
            req.user.division,
            req.user.academicYear,
            quizId,
            QUIZ_CONSTANTS.QUIZ_STREAK_ACCURACY_THRESHOLD as number
          );

        const streakData = {
          quizData: {
            currentStreakCount: streakCalculation.currentStreakCount,
            currentStreakStartDate: streakCalculation.currentStreakStartDate,
            longestStreakCount: streakCalculation.longestStreakCount,
            longestStreakStartDate: streakCalculation.longestStreakStartDate,
          },
          accuracyData: {
            currentStreakCount: accuracyStreakCalculation.currentStreakCount,
            currentStreakStartDate:
              accuracyStreakCalculation.currentStreakStartDate,
            longestStreakCount: accuracyStreakCalculation.longestStreakCount,
            longestStreakStartDate:
              accuracyStreakCalculation.longestStreakStartDate,
          },
        };

        await streakService.upsertStudentStreak(studentInfo, streakData);
        await studentAttemptService.updateStudentAttemptStatus(
          quizId,
          req.user.etherId,
          STUDENT_ATTEMPT_STATUS.COMPLETED
        );

        if (streakCalculation.isNewRecord) {
          logger.info(
            `New streak record for ${req.user.etherId}: ${streakCalculation.currentStreakCount} quizzes!`
          );
        }

        if (streakCalculation.streakBroken) {
          logger.info(
            `Streak was broken for ${req.user.etherId}. Starting new streak.`
          );
        }

        logger.info(
          `Student streak updated: Current=${streakCalculation.currentStreakCount}, Longest=${streakCalculation.longestStreakCount} for user: ${req.user.etherId}`
        );
      } catch (streakError) {
        // Don't fail the quiz submission if streak calculation fails
        logger.error(
          `Error updating streak for ${req.user.etherId}:`,
          streakError
        );
      }
    }

    res.status(200).json({
      success: true,
      message: 'Quiz status updated successfully!',
      data: studentAttempt,
    });
  },
  'quiz-controller.updateStudentAttemptQuizStatus'
);

export const getStudentQuizById = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId, subject, mode } = req.params;

    validateObjectId(quizId);

    const quiz = await quizService.getQuizById(quizId, {
      mode,
      'metaData.subject': subject,
      'metaData.school': req.user.school,
      'metaData.curriculum': req.user.curriculum,
      'metaData.grade': req.user.grade,
      'metaData.division': req.user.division,
      'academicYear.from': req.user.academicYear.from,
      'academicYear.to': req.user.academicYear.to,
    });

    res.status(200).json({
      success: true,
      message: 'Quiz fetched successfully!',
      data: quiz,
    });
  },
  'quiz-controller.getStudentQuizById'
);

export const getQuizQuestionsByQuizId = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);

    const pagination = req.pagination as PaginationInfo | undefined;
    if (pagination) {
      const { page, limit } = pagination;
      const result = await questionService.getQuestionsByQuizIdPaginated(
        quizId,
        page,
        limit,
        'order',
        'asc'
      );
      shuffleRightColumnForMatchTheFollowing(result.questions);
      return res.status(200).json({
        success: true,
        message: 'Questions fetched successfully!',
        data: result,
      });
    }

    const questions = await questionService.getQuestionsByQuizId(quizId);
    shuffleRightColumnForMatchTheFollowing(questions);
    res.status(200).json({
      success: true,
      message: 'Questions fetched successfully!',
      data: questions,
    });
  },
  'quiz-controller.getQuizQuestionsByQuizId'
);

export const getStudentAttemptsByQuizId = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId, mode = '' } = req.params;
    validateObjectId(quizId);

    // Practice Mode now uses adaptive selection instead of simple pagination.
    const skip = 0;

    const { questions, attemptMetadata, quizDetails } =
      await studentAttemptService.getQuestionsWithStudentAttempts(
        quizId,
        req.user.etherId,
        mode,
        skip
      );

    res.status(200).json({
      success: true,
      message: 'Student attempts fetched successfully!',
      data: {
        questions: questions,
        attemptMetadata,
        quizDetails,
        quizId,
      },
    });
  },
  'quiz-controller.getStudentAttemptsByQuizId'
);

export const getStudentAttemptedQuestionsPaginated = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    const { etherId } = req.user;
    const { page, limit } = req.pagination as PaginationInfo;

    validateObjectId(quizId);

    const result =
      await studentAttemptService.getPaginatedAttemptedQuestionsByQuizId(
        quizId,
        etherId,
        page,
        limit
      );

    res.status(200).json({
      success: true,
      message: 'Attempted questions fetched successfully!',
      data: {
        quizId,
        questions: result.questions,
        summary: result.summary,
      },
      pagination: result.pagination,
    });
  },
  'quiz-controller.getStudentAttemptedQuestionsPaginated'
);

export const submitQuestionAnswer = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId, name, email, school, curriculum, grade, division } =
      req.user;
    const { questionId, quizId } = req.params;
    validateObjectId(questionId);
    validateObjectId(quizId);

    if (!curriculum || !grade || !division) {
      throw new AppError(
        'Student information (curriculum, grade, division) is required',
        400
      );
    }

    const {
      studentAnswer,
      isCorrect,
      questionTimeSpent,
      isCompleted,
      totalTimeSpent,
    } = req.body;

    const point = isCorrect ? 1 : 0;
    const status = isCompleted
      ? STUDENT_ATTEMPT_STATUS.COMPLETED
      : STUDENT_ATTEMPT_STATUS.IN_PROGRESS;

    // const quiz = await quizService.getQuizById(quizId);
    const totalQuestions = await questionService.countQuestionsByQuizId(quizId);

    const studentAttempt = await studentAttemptService.upsertStudentAttempt({
      quizId,
      questionId,
      studentInfo: {
        etherId,
        name,
        email,
        school,
        curriculum,
        grade,
        division,
      },
      response: {
        questionId,
        studentAnswer,
        isCorrect,
        point,
        questionTimeSpent,
      },
      status,
      totalTimeSpent,
      totalQuestions,
    });

    res.status(200).json({
      success: true,
      message: 'Question answer submitted successfully!',
      data: studentAttempt,
    });
  },
  'quiz-controller.submitQuestionAnswer'
);

export const updateTiming = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);

    const { endTime, totalTimeSpent } = req.body;
    const { etherId } = req.user;

    if (!endTime || !totalTimeSpent) {
      throw new AppError('End time and total time spent are required', 400);
    }

    const studentAttempt = await studentAttemptService.updateTiming(
      etherId,
      quizId,
      endTime,
      totalTimeSpent
    );

    res.status(200).json({
      success: true,
      message: 'Timing updated successfully!',
      data: studentAttempt,
    });
  },
  'quiz-controller.updateTiming'
);

export const getQuizById = asyncHandler(async (req: Request, res: Response) => {
  const { quizId } = req.params;
  validateObjectId(quizId);

  const quiz = await quizService.getQuizById(quizId);
  res.status(200).json({
    success: true,
    message: 'Quiz fetched successfully!',
    data: quiz,
  });
}, 'quiz-controller.getQuizById');

export const createQuiz = asyncHandler(async (req: Request, res: Response) => {
  const quizDataInput = {
    ...req.body,
    userInfo: {
      userId: req.user.etherId,
      name: req.user.name,
      email: req.user.email,
      createdBy: req.user.etherId,
      updatedBy: req.user.etherId,
    },
    academicYear: req.user.academicYear,
  };

  const validatedQuizData =
    quizValidation.createQuizSchema.parse(quizDataInput);

  const resourceUrls = validatedQuizData.materials.resources;
  let resourceText = null;
  if (resourceUrls && resourceUrls.length > 0) {
    // Parse all PDFs in parallel and combine their text
    const parsedTexts = await Promise.all(
      resourceUrls.map(url => parseTextFromS3PDF(url))
    );
    resourceText = parsedTexts.join('\n\n');
  }

  const newQuiz = await quizService.createQuiz(validatedQuizData);

  if (newQuiz.mode === QUIZ_CONSTANTS.QUIZ_MODE.UNIT_TEST) {
    const practiceModeQuizData = {
      mode: QUIZ_CONSTANTS.QUIZ_MODE.PRACTICE_MODE,
      model: validatedQuizData.model,
      referenceQuizId: newQuiz._id.toString(),
      details: {
        topic: newQuiz.details?.topic
          ? `Practice Mode - ${newQuiz.details.topic}`
          : 'Practice Mode',
        title: newQuiz.details?.title
          ? `Practice Mode - ${newQuiz.details.title}`
          : 'Practice Mode',
        duration: newQuiz.details?.duration || 0,
      },
      metaData: {
        school: newQuiz.metaData?.school || '',
        curriculum: newQuiz.metaData?.curriculum || '',
        grade: newQuiz.metaData?.grade || '',
        division: Array.isArray(newQuiz.metaData?.division)
          ? newQuiz.metaData.division[0] || ''
          : newQuiz.metaData?.division || '',
        subject: newQuiz.metaData?.subject || '',
      },
      materials: {
        chapters: newQuiz.materials?.chapters?.map(c => c.toString()) || [],
        lessonPlans:
          newQuiz.materials?.lessonPlans?.map(l => l.toString()) || [],
        resources: newQuiz.materials?.resources || [],
      },
      resource: resourceText,
      settings: {
        questionCount: QUIZ_CONSTANTS.TARGET_PRACTICE_QUESTIONS.toString(),
        difficultyPercentage: {
          easy: newQuiz.settings?.difficultyPercentage?.easy || 70,
          medium: newQuiz.settings?.difficultyPercentage?.medium || 20,
          hard: newQuiz.settings?.difficultyPercentage?.hard || 10,
        },
      },
      scheduleSettings: {
        allowRetake: true,
        isPublished: newQuiz.scheduleSettings?.isPublished ?? false,
      },
      userInfo: {
        userId: req.user.etherId,
        name: req.user.name,
        email: req.user.email,
        createdBy: req.user.etherId,
        updatedBy: req.user.etherId,
      },
      academicYear: {
        from: newQuiz.academicYear?.from || '',
        to: newQuiz.academicYear?.to || '',
        id: newQuiz.academicYear?.id || null,
      },
    } as z.infer<typeof quizValidation.createQuizSchema>;

    try {
      const practiceModeQuiz =
        await quizService.createQuiz(practiceModeQuizData);
      logger.info(
        `Created Practice Mode quiz ${practiceModeQuiz._id} for Unit Test quiz ${newQuiz._id}`
      );

      const existingQuestions = await questionService.countQuestionsByQuizId(
        practiceModeQuiz._id.toString()
      );

      if (existingQuestions < QUIZ_CONSTANTS.TARGET_PRACTICE_QUESTIONS) {
        const existingJobs = await agenda.jobs({
          name: AGENDA_JOB_NAME.CREATE_PRACTICE_MODE_QUESTIONS,
          'data.quizId': practiceModeQuiz._id.toString(),
          $or: [{ 'data.status': 'pending' }, { 'data.status': 'processing' }],
        });

        if (existingJobs.length === 0) {
          await agenda.schedule(
            'in 5 seconds',
            AGENDA_JOB_NAME.CREATE_PRACTICE_MODE_QUESTIONS,
            {
              quizId: practiceModeQuiz._id.toString(),
              targetCount: QUIZ_CONSTANTS.TARGET_PRACTICE_QUESTIONS,
              status: 'pending',
            }
          );

          logger.info(
            `Scheduled background job to create ${QUIZ_CONSTANTS.TARGET_PRACTICE_QUESTIONS} questions for Practice Mode quiz ${practiceModeQuiz._id}`
          );
        } else {
          logger.info(
            `Job already exists for Practice Mode quiz ${practiceModeQuiz._id}, skipping duplicate`
          );
        }
      } else {
        logger.info(
          `Practice questions already exist for quiz ${practiceModeQuiz._id}, skipping job creation`
        );
      }
    } catch (error) {
      logger.error(`Error creating Practice Mode quiz: ${error}`);
    }
  }

  const totalQuestionsCount = parseInt(
    newQuiz?.settings?.questionCount || '10',
    10
  );

  const quizMetaData = newQuiz.metaData;
  let maxQuestions = 20;
  if (quizMetaData) {
    const divisions = Array.isArray(quizMetaData.division)
      ? quizMetaData.division
      : [quizMetaData.division];
    for (const division of divisions) {
      const defaultQuizConfig =
        await defaultQuizConfigService.getDefaultQuizConfigByFilter({
          school: quizMetaData.school,
          curriculum: quizMetaData.curriculum,
          grade: quizMetaData.grade,
          division: division?.toString?.() ?? String(division),
          subject: quizMetaData.subject,
        });
      if (defaultQuizConfig?.maxQuestions != null) {
        maxQuestions = defaultQuizConfig.maxQuestions;
        break;
      }
    }
  }

  const teacherAdded = validatedQuizData.teacherAddedQuestions || [];
  let teacherCount = 0;
  let existingQuestionsForPrompt: QuestionGenerator.GeneratedQuestion[] = [];

  if (teacherAdded.length > 0) {
    teacherCount = Math.min(
      teacherAdded.length,
      totalQuestionsCount,
      maxQuestions
    );
    const questionsToPersist = teacherAdded.slice(
      0,
      teacherCount
    ) as TeacherQuestionInput[];
    const materials = {
      chapters:
        newQuiz?.materials?.chapters?.map((c: any) => c.toString()) || [],
      lessonPlans:
        newQuiz?.materials?.lessonPlans?.map((l: any) => l.toString()) || [],
    };
    const userInfo = {
      name: req.user?.name,
      email: req.user?.email,
      createdBy: req.user?.etherId,
      updatedBy: req.user?.etherId,
    };
    existingQuestionsForPrompt = await persistTeacherQuestions({
      quizId: newQuiz._id.toString(),
      teacherQuestions: questionsToPersist,
      materials,
      userInfo,
    });
  }

  const remainingToGenerate = totalQuestionsCount - teacherCount;

  if (remainingToGenerate === 0) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // Stream each teacher question to the frontend before completing
    res.write('event: progress\n');
    res.write(
      `data: ${JSON.stringify({
        status: 'generating',
        message: 'Processing uploaded questions...',
      })}\n\n`
    );

    for (let i = 0; i < existingQuestionsForPrompt.length; i++) {
      const question = existingQuestionsForPrompt[i];
      res.write(`data: ${JSON.stringify(question)}\n\n`);
      res.write('event: progress\n');
      res.write(
        `data: ${JSON.stringify({
          status: 'generating',
          current: i + 1,
          total: totalQuestionsCount,
          message: `Loaded ${i + 1} of ${totalQuestionsCount} questions`,
        })}\n\n`
      );
    }

    res.write('event: progress\n');
    res.write(
      `data: ${JSON.stringify({ status: 'completed', message: 'All questions added by teacher' })}\n\n`
    );
    res.write('event: quiz\n');
    res.write(`data: ${JSON.stringify(newQuiz)}\n\n`);
    res.end();
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Stream teacher-added questions first (so client receives full list in order)
  if (existingQuestionsForPrompt.length > 0) {
    res.write('event: progress\n');
    res.write(
      `data: ${JSON.stringify({
        status: 'generating',
        message: 'Processing uploaded questions...',
      })}\n\n`
    );

    for (let i = 0; i < existingQuestionsForPrompt.length; i++) {
      const question = existingQuestionsForPrompt[i];
      res.write(`data: ${JSON.stringify(question)}\n\n`);
      res.write('event: progress\n');
      res.write(
        `data: ${JSON.stringify({
          status: 'generating',
          current: i + 1,
          total: totalQuestionsCount,
          message: `Loaded ${i + 1} of ${totalQuestionsCount} questions`,
        })}\n\n`
      );
    }
  }

  const modelConfig = getLLMConfigFromModelName(validatedQuizData.model);

  const quizData: questionCreationTypes.QuizDataForQuestionCreation = {
    quizId: newQuiz._id.toString(),
    details: newQuiz.details!,
    metaData: newQuiz.metaData!,
    materials: {
      chapters:
        newQuiz?.materials?.chapters?.map(chapter => chapter.toString()) || [],
      lessonPlans:
        newQuiz?.materials?.lessonPlans?.map(lessonPlan =>
          lessonPlan.toString()
        ) || [],
      resources: newQuiz?.materials?.resources || [],
    },
    resourceText: resourceText,
    settings: (newQuiz?.settings || {
      questionCount: newQuiz?.settings?.questionCount || '10',
      difficultyPercentage: {
        easy: newQuiz?.settings?.difficultyPercentage?.easy || 70,
        medium: newQuiz?.settings?.difficultyPercentage?.medium || 20,
        hard: newQuiz?.settings?.difficultyPercentage?.hard || 10,
      },
    }) as questionCreationTypes.QuizDataForQuestionCreation['settings'],
    sampleQuestions: validatedQuizData.sampleQuestions || [],
    model: validatedQuizData.model,
  };

  try {
    res.write('event: progress\n');
    res.write(
      `data: ${JSON.stringify({ status: 'generating', message: 'Starting question generation...' })}\n\n`
    );

    let aiQuestionCount = 0;

    await QuestionGenerator.generateQuestions(quizData, req.user, {
      modelConfig,
      totalToGenerate: remainingToGenerate,
      startOrder: teacherCount + 1,
      existingQuestions: existingQuestionsForPrompt,
      onQuestion: (question: QuestionGenerator.GeneratedQuestion) => {
        aiQuestionCount++;
        const currentTotal = teacherCount + aiQuestionCount;
        res.write(`data: ${JSON.stringify(question)}\n\n`);
        res.write('event: progress\n');
        res.write(
          `data: ${JSON.stringify({
            status: 'generating',
            current: currentTotal,
            total: totalQuestionsCount,
            message: `Generated ${currentTotal} of ${totalQuestionsCount} questions`,
          })}\n\n`
        );
      },
    });

    await quizService.updateQuizQuestionCount(newQuiz._id.toString());

    res.write('event: progress\n');
    res.write(
      `data: ${JSON.stringify({ status: 'completed', message: 'All questions generated successfully' })}\n\n`
    );

    res.write('event: quiz\n');
    res.write(`data: ${JSON.stringify(newQuiz)}\n\n`);
    res.end();
  } catch (error) {
    logger.error(`Error during question generation:`, error);

    res.write('event: error\n');
    res.write(
      `data: ${JSON.stringify({
        error: 'Failed to generate questions',
        message: error instanceof Error ? error.message : String(error),
      })}\n\n`
    );
    res.end();

    return;
  }
}, 'quiz-controller.createQuiz');

export const updateQuizScheduleSettings = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);
    const scheduleSettings =
      quizValidation.updateQuizScheduleSettingsSchema.parse(req.body);
    console.log('req.user.etherId', req.user.etherId);
    const quiz = await quizService.updateQuizScheduleSettings(
      req.user.etherId,
      quizId,
      scheduleSettings,
      req.user.school
    );

    res.status(200).json({
      success: true,
      message: 'Quiz schedule settings updated successfully!',
      data: quiz,
    });
  },
  'quiz-controller.updateQuizScheduleSettings'
);

/**
 * Teacher-only: same payload as admin quiz review (`status` + optional `feedback`),
 * limited to Practice Mode quizzes created by the authenticated teacher
 * within the authenticated academic year.
 */
export const updatePracticeModeQuizReviewStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);

    const { status, feedback } = quizValidation.updateQuizStatusSchema.parse(
      req.body
    );

    const quiz = await quizService.getQuizById(quizId);

    if (quiz.mode !== QUIZ_CONSTANTS.QUIZ_MODE.PRACTICE_MODE) {
      throw new AppError(
        'Only Practice Mode quizzes can be updated through this endpoint',
        400
      );
    }

    // Restrict updates to quizzes created by this teacher
    if (quiz.userInfo?.createdBy !== req.user.etherId) {
      throw new AppError('Forbidden', 403);
    }

    // Restrict updates to the teacher's school
    if (quiz.metaData?.school !== req.user.school) {
      throw new AppError('Forbidden', 403);
    }

    // Restrict updates to the teacher's current academic year window
    if (
      quiz.academicYear?.from !== req.user.academicYear.from ||
      quiz.academicYear?.to !== req.user.academicYear.to
    ) {
      throw new AppError('Forbidden', 403);
    }

    const updated = await quizService.updateQuizStatus(quizId, {
      status,
      feedback: feedback ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'Practice mode quiz status updated successfully!',
      data: updated,
    });
  },
  'quiz-controller.updatePracticeModeQuizReviewStatus'
);

export const deleteQuiz = asyncHandler(async (req: Request, res: Response) => {
  const { quizId } = req.params;
  validateObjectId(quizId);

  const quiz = await quizService.getQuizById(quizId);

  if (!quiz) {
    throw new AppError('Quiz not found', 404);
  }

  if (quiz.mode === QUIZ_CONSTANTS.QUIZ_MODE.UNIT_TEST) {
    const practiceQuiz =
      await quizService.getPracticeModeQuizByReferenceQuizId(quizId);

    if (practiceQuiz) {
      const practiceQuizId = practiceQuiz._id.toString();

      try {
        // First, find all jobs (including running ones)
        const allJobs = await agenda.jobs({
          name: AGENDA_JOB_NAME.CREATE_PRACTICE_MODE_QUESTIONS,
          'data.quizId': practiceQuizId,
        });

        // Disable and remove all jobs (including running ones)
        for (const job of allJobs) {
          await job.disable();
          await job.remove();
        }

        logger.info(
          `Cancelled and removed ${allJobs.length} agenda job(s) for Practice Mode quiz ${practiceQuizId}`
        );
      } catch (error) {
        logger.error(
          `Error cancelling agenda job for Practice Mode quiz ${practiceQuizId}: ${error}`
        );
      }

      await questionService.deleteAllQuestionsByQuizId(practiceQuizId);

      await quizService.deleteQuizById(practiceQuizId);

      logger.info(
        `Deleted Practice Mode quiz ${practiceQuizId} and its questions for Unit Test ${quizId}`
      );
    }
  }

  await questionService.deleteAllQuestionsByQuizId(quizId);

  await quizService.deleteQuizById(quizId);

  res.status(200).json({
    success: true,
    message: 'Quiz deleted successfully!',
  });
}, 'quiz-controller.deleteQuiz');
