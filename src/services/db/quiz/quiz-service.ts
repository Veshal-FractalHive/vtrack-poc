import moment from 'moment';
import { z } from 'zod';
import Quiz from '../../../models/db/quiz-model.js';
import logger from '../../../config/logger.js';
import { createQuizSchema } from '../../../validations/quiz-validations.js';
import StudentAttempt from '../../../models/db/student-attempts-model.js';
import { STUDENT_ATTEMPT_STATUS } from '../../../utils/constants/question.js';
import { AppError } from '../../../utils/AppError.js';
import { QUIZ_MODE, QUIZ_STATUS } from '../../../utils/constants/quiz.js';
import * as PAGINATION_CONSTANTS from '../../../utils/constants/pagination.js';
import mongoose from 'mongoose';
import Question from '../../../models/db/questions-model.js';
import { getUniqueAttemptedQuizCountsByStudent } from '../analytics/student-attempt-count-service.js';
import {
  getNotificationService,
  EmailTemplateKey,
} from '../../notification/index.js';
import { getAllQuizReviewers } from '../../external/getAdminEmails.js';

export const getQuizById = async (
  quizId: string,
  filter?: {
    mode?: string;
    'metaData.subject'?: string;
    'metaData.grade'?: string;
    'metaData.division'?: string;
    'academicYear.from'?: string;
    'academicYear.to'?: string;
    'metaData.school'?: string;
    'metaData.curriculum'?: string;
  }
) => {
  const query = {
    _id: quizId,
    ...(filter || {}),
  };

  const quiz = await Quiz.findOne(query).lean();

  if (!quiz) {
    throw new AppError('Quiz not found', 404);
  }

  return quiz;
};

export const getStudentQuizByAccademicYear = async (
  academicYear: { from: string; to: string },
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  filter: {
    'metaData.subject'?: string;
    mode?: string;
    'scheduleSettings.isPublished'?: boolean;
    status?: string;
  },
  page: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC
) => {
  const query = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': [division],
    'academicYear.from': academicYear.from,
    'academicYear.to': academicYear.to,
    status: { $ne: QUIZ_STATUS.APPROVED as string },
    ...filter,
  };

  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const totalCount = await Quiz.countDocuments(query);

  const quizzes = await Quiz.find(query)
    .skip(skip)
    .limit(limit)
    .sort({ [sortField]: sortDirection });

  return {
    quizzes,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    totalCount,
    limit,
  };
};

export const getStudentQuizByStatus = async (
  academicYear: { from: string; to: string },
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  etherId: string,
  screen: string,
  quizFilter: Record<string, unknown>,
  studentAttemptFilter: Record<string, unknown>,
  page: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC
) => {
  const currentDate = moment().toDate();
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const quizMatchConditions: Record<string, unknown> = {
    'quizDetails.academicYear.from': academicYear.from,
    'quizDetails.academicYear.to': academicYear.to,
    'quizDetails.metaData.school': school,
    'quizDetails.metaData.curriculum': curriculum,
    'quizDetails.metaData.grade': grade,
    'quizDetails.metaData.division': division,
    'quizDetails.scheduleSettings.isPublished': true,
    'quizDetails.status': QUIZ_STATUS.APPROVED as string,
  };

  if (quizFilter.mode) {
    quizMatchConditions['quizDetails.mode'] = quizFilter.mode;
  }

  if (quizFilter['metaData.subject']) {
    quizMatchConditions['quizDetails.metaData.subject'] =
      quizFilter['metaData.subject'];
  }

  if (screen === 'dashboard') {
    // Show all quizzes that haven't expired (including upcoming quizzes)
    // This includes: started quizzes, upcoming quizzes (not started yet), and quizzes with no start date
    quizMatchConditions.$expr = {
      $and: [
        // Original logic: Only show quizzes that have started
        // {
        //   $or: [
        //     {
        //       $eq: [
        //         { $ifNull: ['$quizDetails.scheduleSettings.startDate', null] },
        //         null,
        //       ],
        //     },
        //     { $lte: ['$quizDetails.scheduleSettings.startDate', currentDate] },
        //   ],
        // },
        {
          $or: [
            {
              $eq: [
                { $ifNull: ['$quizDetails.scheduleSettings.endDate', null] },
                null,
              ],
            },
            { $gte: ['$quizDetails.scheduleSettings.endDate', currentDate] },
          ],
        },
      ],
    };
  }

  const countPipeline = [
    {
      $match: studentAttemptFilter,
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quizDetails',
      },
    },
    {
      $unwind: {
        path: '$quizDetails',
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $match: quizMatchConditions,
    },
    {
      $count: 'total',
    },
  ];

  const countResult = await StudentAttempt.aggregate(countPipeline);
  let totalCount = countResult.length > 0 ? countResult[0].total : 0;

  let studentAttemptQuizzes = await StudentAttempt.aggregate([
    {
      $match: studentAttemptFilter,
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quizDetails',
      },
    },
    {
      $unwind: {
        path: '$quizDetails',
        preserveNullAndEmptyArrays: screen === 'dashboard', // Allow null for dashboard to add unattempted quizzes
      },
    },
    {
      $match: quizMatchConditions,
    },
    {
      $sort: { [sortField]: sortDirection },
    },
    {
      $skip: (page - 1) * limit,
    },
    {
      $limit: limit,
    },
    {
      $project: {
        quizId: 0,
      },
    },
  ]);

  // Add studentAlreadyCompleted field to existing attempts
  studentAttemptQuizzes = studentAttemptQuizzes.map(quiz => ({
    ...quiz,
    studentAlreadyCompleted: false, // In-progress quizzes are not completed yet
  }));

  if (screen === 'dashboard') {
    const attemptedQuizIds = await StudentAttempt.distinct('quizId', {
      'studentInfo.etherId': etherId,
    });

    // Get completed quiz IDs for this student
    const completedAttempts = await StudentAttempt.find({
      'studentInfo.etherId': etherId,
      status: {
        $in: [STUDENT_ATTEMPT_STATUS.COMPLETED, STUDENT_ATTEMPT_STATUS.EXPIRED],
      },
    })
      .select('quizId')
      .lean();

    const completedQuizIds = completedAttempts.map(attempt =>
      attempt.quizId.toString()
    );

    // Filter for unattempted quizzes
    const unattemptedQuizFilter: Record<string, unknown> = {
      _id: { $nin: attemptedQuizIds },
      'academicYear.from': academicYear.from,
      'academicYear.to': academicYear.to,
      'metaData.school': school,
      'metaData.curriculum': curriculum,
      'metaData.grade': grade,
      'metaData.division': division,
      'scheduleSettings.isPublished': true,
      status: QUIZ_STATUS.APPROVED as string,
    };

    if (quizFilter.mode) {
      unattemptedQuizFilter.mode = quizFilter.mode;
    }
    if (quizFilter['metaData.subject']) {
      unattemptedQuizFilter['metaData.subject'] =
        quizFilter['metaData.subject'];
    }

    // Show all quizzes that haven't expired (including upcoming quizzes)
    // This includes: started quizzes, upcoming quizzes (not started yet), and quizzes with no start date
    const timeConditions: Record<string, unknown>[] = [
      // Original logic: Only show quizzes that have started
      // {
      //   $or: [
      //     { 'scheduleSettings.startDate': { $exists: false } },
      //     { 'scheduleSettings.startDate': null },
      //     { 'scheduleSettings.startDate': { $lte: currentDate } },
      //   ],
      // },
      {
        $or: [
          { 'scheduleSettings.endDate': { $exists: false } },
          { 'scheduleSettings.endDate': null },
          { 'scheduleSettings.endDate': { $gte: currentDate } },
        ],
      },
    ];

    unattemptedQuizFilter.$and = timeConditions;

    // Filter for retakable completed quizzes
    const retakableCompletedFilter: Record<string, unknown> = {
      _id: { $in: completedQuizIds.map(id => new mongoose.Types.ObjectId(id)) },
      'academicYear.from': academicYear.from,
      'academicYear.to': academicYear.to,
      'metaData.school': school,
      'metaData.curriculum': curriculum,
      'metaData.grade': grade,
      'metaData.division': division,
      'scheduleSettings.isPublished': true,
      'scheduleSettings.allowRetake': true,
      status: QUIZ_STATUS.APPROVED as string,
    };

    if (quizFilter.mode === QUIZ_MODE.PRACTICE_MODE) {
      // Practice mode should never be retakable once completed/expired
      retakableCompletedFilter._id = { $in: [] };
    } else if (quizFilter.mode) {
      retakableCompletedFilter.mode = quizFilter.mode;
    } else {
      retakableCompletedFilter.mode = { $ne: QUIZ_MODE.PRACTICE_MODE };
    }
    if (quizFilter['metaData.subject']) {
      retakableCompletedFilter['metaData.subject'] =
        quizFilter['metaData.subject'];
    }

    retakableCompletedFilter.$and = timeConditions;

    // Count total quizzes (unattempted + retakable completed)
    const totalUnattemptedQuizzes = await Quiz.countDocuments(
      unattemptedQuizFilter
    );
    const totalRetakableCompleted = await Quiz.countDocuments(
      retakableCompletedFilter
    );
    totalCount += totalUnattemptedQuizzes + totalRetakableCompleted;

    const attemptedQuizzesCount = studentAttemptQuizzes.length;
    const skip = Math.max(0, (page - 1) * limit - attemptedQuizzesCount);
    const limitRemaining = limit - attemptedQuizzesCount;

    if (limitRemaining > 0) {
      // First, get retakable completed quizzes
      const retakableCompletedQuizzes = await Quiz.find(
        retakableCompletedFilter
      )
        .skip(skip)
        .limit(limitRemaining)
        .sort({ [sortField]: sortDirection })
        .lean();

      // Get the actual attempt statuses for these retakable quizzes
      const retakableQuizIds = retakableCompletedQuizzes.map(quiz => quiz._id);
      const retakableAttempts = await StudentAttempt.find({
        'studentInfo.etherId': etherId,
        quizId: { $in: retakableQuizIds },
      })
        .select('quizId status')
        .lean();

      const attemptStatusMap = new Map(
        retakableAttempts.map(attempt => [
          attempt.quizId.toString(),
          attempt.status,
        ])
      );

      const formattedRetakableQuizzes = retakableCompletedQuizzes.map(quiz => ({
        quizDetails: quiz,
        status:
          attemptStatusMap.get(quiz._id.toString()) ||
          STUDENT_ATTEMPT_STATUS.COMPLETED, // Default to completed if not found
        studentAlreadyCompleted: true,
        studentInfo: {
          etherId,
          school,
          curriculum,
          grade,
          division,
        },
      }));

      studentAttemptQuizzes = [
        ...studentAttemptQuizzes,
        ...formattedRetakableQuizzes,
      ];

      // Then, get unattempted quizzes if there's still room
      const limitForUnattempted =
        limitRemaining - retakableCompletedQuizzes.length;
      const skipForUnattempted = Math.max(0, skip - totalRetakableCompleted);

      if (limitForUnattempted > 0) {
        const unattemptedQuizzes = await Quiz.find(unattemptedQuizFilter)
          .skip(skipForUnattempted)
          .limit(limitForUnattempted)
          .sort({ [sortField]: sortDirection })
          .lean();

        const formattedUnattemptedQuizzes = unattemptedQuizzes.map(quiz => ({
          quizDetails: quiz,
          status: STUDENT_ATTEMPT_STATUS.NOT_STARTED, // Unattempted quizzes are always not-started
          studentAlreadyCompleted: false,
          studentInfo: {
            etherId,
            school,
            curriculum,
            grade,
            division,
          },
        }));

        studentAttemptQuizzes = [
          ...studentAttemptQuizzes,
          ...formattedUnattemptedQuizzes,
        ];
      }
    }
  } else {
    // For results screen, add studentAlreadyCompleted as true since these are completed/expired
    studentAttemptQuizzes = studentAttemptQuizzes.map(quiz => ({
      ...quiz,
      studentAlreadyCompleted: true,
    }));
  }

  return {
    quizzes: studentAttemptQuizzes,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    totalCount,
    limit,
  };
};

export const getExpiredQuizzesForStudent = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  subject: string,
  mode: string,
  page: number,
  limit: number,
  sortField: string,
  sortOrder: 'asc' | 'desc'
) => {
  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const now = moment().toDate();

  const query: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': division,
    'scheduleSettings.endDate': {
      $lte: now,
    },
    status: QUIZ_STATUS.APPROVED as string,
    'scheduleSettings.isPublished': true,
  };

  if (subject) {
    query['metaData.subject'] = subject;
  }

  if (mode) {
    query['mode'] = mode;
  }

  // First, find all expired quizzes for the student's school, curriculum, grade, and division
  const expiredQuizzes = await Quiz.aggregate([
    {
      $match: query,
    },
    {
      $lookup: {
        from: 'studentattempts',
        let: { quizId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$quizId', '$$quizId'] },
                  { $eq: ['$studentInfo.etherId', etherId] },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              status: 1,
            },
          },
        ],
        as: 'studentAttempts',
      },
    },
    {
      $addFields: {
        hasAttempt: { $gt: [{ $size: '$studentAttempts' }, 0] },
        attemptStatus: {
          $ifNull: [{ $arrayElemAt: ['$studentAttempts.status', 0] }, null],
        },
      },
    },
    {
      $match: {
        $or: [
          // Case 1: Student hasn't attempted the quiz at all
          { hasAttempt: false },
          // Case 2: Student has attempted but status is in-progress or abandoned
          {
            hasAttempt: true,
            attemptStatus: {
              $in: [
                STUDENT_ATTEMPT_STATUS.IN_PROGRESS,
                STUDENT_ATTEMPT_STATUS.ABANDONED,
              ],
            },
          },
        ],
      },
    },
    {
      $project: {
        studentAttempts: 0,
        hasAttempt: 0,
        attemptStatus: 0,
      },
    },
    {
      $sort: {
        'scheduleSettings.endDate': -1, // Most recently expired first
      },
    },
    {
      $skip: skip,
    },
    {
      $limit: limit,
    },
    {
      $sort: { [sortField]: sortDirection },
    },
  ]);

  return expiredQuizzes;
};

export const getStudentQuizSummaryByEtherId = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string
) => {
  const now = new Date();

  const [summary] = await Quiz.aggregate([
    {
      $match: {
        'metaData.school': school,
        'metaData.curriculum': curriculum,
        'metaData.grade': grade,
        'metaData.division': division,
        status: { $ne: QUIZ_STATUS.APPROVED as string },
      },
    },
    {
      $lookup: {
        from: 'studentattempts',
        let: { quizId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$quizId', '$$quizId'] },
                  { $eq: ['$studentInfo.etherId', etherId] },
                  { $eq: ['$studentInfo.school', school] },
                  { $eq: ['$studentInfo.curriculum', curriculum] },
                  { $eq: ['$studentInfo.grade', grade] },
                  { $eq: ['$studentInfo.division', division] },
                ],
              },
            },
          },
          {
            $project: {
              _id: 0,
              attemptedQuiz: {
                $cond: [
                  { $ne: ['$status', STUDENT_ATTEMPT_STATUS.NOT_STARTED] },
                  true,
                  false,
                ],
              },
            },
          },
          { $limit: 1 },
        ],
        as: 'studentAttempt',
      },
    },
    {
      $addFields: {
        attemptedQuiz: {
          $ifNull: [
            { $arrayElemAt: ['$studentAttempt.attemptedQuiz', 0] },
            false,
          ],
        },
        isActive: {
          $cond: {
            if: {
              $and: [
                { $lte: ['$scheduleSettings.startDate', now] },
                {
                  $or: [
                    { $gte: ['$scheduleSettings.endDate', now] },
                    { $not: ['$scheduleSettings.endDate'] },
                  ],
                },
              ],
            },
            then: true,
            else: false,
          },
        },
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalQuizCount: { $sum: 1 },
              attemptedQuizCount: {
                $sum: { $cond: ['$attemptedQuiz', 1, 0] },
              },
            },
          },
        ],
        quizzes: [
          {
            $project: {
              _id: 1,
              mode: 1,
              details: 1,
              settings: 1,
              scheduleSettings: 1,
              metaData: 1,
              materials: 1,
              userInfo: 1,
              academicYear: 1,
              attemptedQuiz: 1,
              isActive: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        attemptedQuizCount: {
          $ifNull: [{ $arrayElemAt: ['$totals.attemptedQuizCount', 0] }, 0],
        },
        totalQuizCount: {
          $ifNull: [{ $arrayElemAt: ['$totals.totalQuizCount', 0] }, 0],
        },
        quizzes: '$quizzes',
      },
    },
  ]);

  return (
    summary ?? {
      attemptedQuizCount: 0,
      totalQuizCount: 0,
      quizzes: [],
    }
  );
};

export const getPublishedQuizzesForStreak = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  academicYear: { from: string; to: string }
) =>
  await Quiz.find({
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': division,
    'academicYear.from': academicYear.from,
    'academicYear.to': academicYear.to,
    'scheduleSettings.isPublished': true,
    mode: { $in: ['Unit Test', 'Quick Quiz'] },
  })
    .sort({ [PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD]: 1 })
    .select('_id createdAt')
    .lean();

export const getStudentCompletedQuizzesByAccademicYear = async (
  academicYear: { from: string; to: string },
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  etherId: string,
  filter?: {
    'metaData.subject'?: string;
    mode?: string;
  },
  page: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC
) => {
  const completedAttempts = await StudentAttempt.find(
    {
      'studentInfo.etherId': etherId,
      status: {
        $in: [
          STUDENT_ATTEMPT_STATUS.COMPLETED,
          STUDENT_ATTEMPT_STATUS.ABANDONED,
          STUDENT_ATTEMPT_STATUS.EXPIRED,
        ],
      },
    },
    { quizId: 1, _id: 0 }
  ).lean();

  const completedQuizIds = completedAttempts.map(attempt => attempt.quizId);

  const query: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': division,
    'academicYear.from': academicYear.from,
    'academicYear.to': academicYear.to,
    'scheduleSettings.isPublished': true,
    status: { $ne: QUIZ_STATUS.APPROVED as string },
    ...filter,
  };

  if (completedQuizIds.length > 0) {
    query._id = { $in: completedQuizIds };
  }

  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const totalCount = await Quiz.countDocuments(query);

  const quizzes = await Quiz.find(query)
    .skip(skip)
    .limit(limit)
    .sort({ [sortField]: sortDirection })
    .lean();

  return {
    quizzes,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    totalCount,
    limit,
  };
};

export const createQuiz = async (quizData: z.infer<typeof createQuizSchema>) =>
  await Quiz.create(quizData);

export const deleteQuizById = async (quizId: string) =>
  await Quiz.findByIdAndDelete(quizId);

export const updateQuizQuestionCount = async (quizId: string) => {
  const count = await Question.countDocuments({ quizId });
  await Quiz.findByIdAndUpdate(quizId, {
    $set: { 'settings.questionCount': count.toString() },
  });
};

/**
 * Builds template variables for the Quiz Approval Request email.
 */
function buildQuizApprovalEmailVariables(
  etherId: string,
  quiz: {
    details?: { title?: string; name?: string } | null;
    userInfo?: { name?: string; email?: string } | null;
    metaData?: {
      subject?: string;
      grade?: string;
      division?: string | string[];
    } | null;
    scheduleSettings?: { startDate?: Date | null } | null;
  },
  quizId: string
): Record<string, string> {
  const quizTitle =
    quiz.details?.title ?? quiz.details?.name ?? 'Untitled Quiz';
  const teacherName = quiz.userInfo?.name ?? quiz.userInfo?.email ?? 'Teacher';
  const subject = quiz.metaData?.subject ?? '';
  const grade = quiz.metaData?.grade ?? '';
  const divisions = quiz.metaData?.division;
  const divisionText = Array.isArray(divisions)
    ? divisions.join(', ')
    : (divisions ?? '');
  const className =
    grade && divisionText ? `${grade}-${divisionText}` : grade || divisionText;

  const startDateRaw = quiz.scheduleSettings?.startDate;
  const publishDate =
    startDateRaw != null &&
    typeof startDateRaw === 'object' &&
    'toLocaleDateString' in startDateRaw &&
    typeof (startDateRaw as Date).toLocaleDateString === 'function'
      ? (startDateRaw as Date).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : '';

  const approvalLinkBase =
    process.env.QUIZ_APPROVAL_BASE_URL ??
    'https://staging.stellarworldschool.com/app/home';
  const approvalLink = `${approvalLinkBase}`;

  console.log('approvalLink', approvalLink);
  return {
    recipient_name: 'Admin',
    quiz_name: quizTitle,
    teacher_name: teacherName,
    subject,
    class_name: className,
    publish_date: publishDate ?? '',
    approval_link: approvalLink,
    button_text: 'Review Quiz',
    platform_name: 'Ether Elevate',
    team_signature: 'The Ether Elevate Team',
  };
}

export const updateQuizScheduleSettings = async (
  etherId: string,
  quizId: string,
  updateData: {
    division?: string[];
    isPublished?: boolean;
    startDate?: Date;
    endDate?: Date;
    allowRetake?: boolean;
  },
  school: string
) => {
  const existingQuiz = await Quiz.findById(quizId);

  if (!existingQuiz) {
    throw new AppError('Quiz not found', 404);
  }

  const updateQuery: Record<string, unknown> = {};

  if (updateData.division) {
    updateQuery['metaData.division'] = updateData.division;
  }

  if (updateData.isPublished) {
    updateQuery['scheduleSettings.isPublished'] = updateData.isPublished;
  }

  if (updateData.startDate) {
    updateQuery['scheduleSettings.startDate'] = updateData.startDate;
  }

  if (updateData.endDate) {
    updateQuery['scheduleSettings.endDate'] = updateData.endDate;
  }

  if (updateData.allowRetake) {
    updateQuery['scheduleSettings.allowRetake'] = updateData.allowRetake;
  }

  if (updateData.isPublished) {
    updateQuery['scheduleSettings.isPublished'] = updateData.isPublished;
  }
  const quiz = await Quiz.findByIdAndUpdate(quizId, updateQuery, {
    new: true,
  }).lean();

  const isBeingPublished =
    (updateData.isPublished === true ||
      updateQuery['scheduleSettings.isPublished'] === true) &&
    !existingQuiz.scheduleSettings?.isPublished;

  if (existingQuiz.mode === 'Unit Test' && isBeingPublished) {
    const practiceModeQuiz = await Quiz.findOne({
      mode: 'Practice Mode',
      referenceQuizId: quizId,
    });

    if (practiceModeQuiz) {
      const practiceModeUpdateQuery: Record<string, unknown> = {};

      if (updateData.startDate) {
        practiceModeUpdateQuery['scheduleSettings.startDate'] =
          updateData.endDate;
      }
      // This logic is changed because srinandhan told us to give pratice mode quiz start date as end date of unit test quiz
      // if (updateData.endDate) {
      //   practiceModeUpdateQuery['scheduleSettings.endDate'] =
      //     updateData.endDate;
      // }

      practiceModeUpdateQuery['scheduleSettings.isPublished'] = true;

      await Quiz.findByIdAndUpdate(
        practiceModeQuiz._id,
        practiceModeUpdateQuery,
        { new: true }
      );
      logger.info(
        `Published Practice Mode quiz ${practiceModeQuiz._id} for Unit Test ${quizId}`
      );
    }
  }

  if (isBeingPublished && quiz) {
    const quizReviewers = await getAllQuizReviewers({ school: school });

    const adminEmails = quizReviewers?.data.map(user => user.email) ?? [];
    if (adminEmails.length > 0) {
      try {
        const notificationService = getNotificationService();
        const variables = buildQuizApprovalEmailVariables(
          etherId,
          quiz,
          quizId
        );

        await notificationService.sendNotification({
          templateKey: EmailTemplateKey.QUIZ_APPROVAL_REQUEST,
          to: adminEmails,
          variables,
        });
        logger.info(
          `Sent quiz approval request email for quiz ${quizId} to admins: ${adminEmails.join(', ')}`
        );
      } catch (error) {
        logger.error(
          `Failed to send quiz approval request email for quiz ${quizId}`,
          error
        );
      }
    } else {
      logger.warn('No quiz reviewers found; skipping quiz approval email');
    }
  }

  return quiz;
};

export const getTotalQuizzes = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  subject?: string,
  startDate?: string,
  endDate?: string,
  showPracticeMode: boolean = false
) => {
  const query: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': division,
    'scheduleSettings.isPublished': true,
    status: QUIZ_STATUS.APPROVED as string,
    mode: showPracticeMode
      ? QUIZ_MODE.PRACTICE_MODE
      : { $ne: QUIZ_MODE.PRACTICE_MODE },
  };

  // Apply date filters only when both provided; use Date objects for MongoDB (same as other quiz queries)
  if (startDate) {
    query['scheduleSettings.startDate'] = { $gte: moment(startDate).toDate() };
  }
  if (endDate) {
    query['scheduleSettings.startDate'] = {
      ...(query['scheduleSettings.startDate'] as Record<string, unknown>),
      $lte: moment(endDate).toDate(),
    };
  }

  // Exclude status and scheduleSettings.startDate filters for Practice Mode quizzes
  // Only apply these filters when mode is NOT Practice Mode

  if (subject) {
    query['metaData.subject'] = subject;
  }
  const totalQuizzes = await Quiz.countDocuments(query);
  return totalQuizzes;
};

export const getTotalQuizzesForStudent = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  subject?: string
) => {
  const query: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': division,
    'scheduleSettings.isPublished': true,
    status: QUIZ_STATUS.APPROVED as string,
    'scheduleSettings.endDate': { $lte: moment().toDate() },
  };

  if (subject) {
    query['metaData.subject'] = subject;
  }

  const totalQuizzes = await Quiz.countDocuments(query);
  return totalQuizzes;
};

export const getAllQuizzesBySchool = async (
  schools: string[],
  pageNumber: number,
  limitNumber: number,
  sortOrder: 'asc' | 'desc',
  filter: Record<string, unknown>,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  academicYear?: { from?: string; to?: string; id?: string }
) => {
  const query = {
    'metaData.school': { $in: schools },
    ...filter,
    ...(academicYear
      ? {
          'academicYear.from': academicYear.from,
          'academicYear.to': academicYear.to,
        }
      : {}),
  };

  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const skip = (pageNumber - 1) * limitNumber;

  const totalCount = await Quiz.countDocuments(query);
  console.log('query-->', query);
  const quizzes = await Quiz.find(query)
    .skip(skip)
    .limit(limitNumber)
    .sort({ [sortField]: sortDirection });

  return {
    quizzes,
    currentPage: pageNumber,
    totalPages: Math.ceil(totalCount / limitNumber),
    totalCount,
    limit: limitNumber,
  };
};

export const updateQuizStatus = async (
  quizId: string,
  { status, feedback }: { status: string; feedback: string | null }
) => {
  const quiz = await Quiz.findById(quizId).lean();

  if (!quiz) {
    throw new AppError('Quiz not found', 404);
  }

  // Update the main quiz
  const updatedQuiz = await Quiz.findByIdAndUpdate(
    quizId,
    { status, feedback },
    { new: true }
  ).lean();

  // If it's a Unit Test, update all quizzes referencing it
  // if (quiz.mode === QUIZ_MODE.UNIT_TEST) {
  //   await Quiz.updateMany({ referenceQuizId: quizId }, { status, feedback });
  // }

  return updatedQuiz;
};

export const getQuizDataForTeacherDashboard = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  academicYear: { from: string; to: string },
  subjects: string[],
  searchQuery: string,
  isClassTeacher: boolean,
  page: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  startDate?: string,
  endDate?: string,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC
) => {
  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const query: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'academicYear.from': academicYear.from,
    'academicYear.to': academicYear.to,
    mode: {
      $in: [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST, QUIZ_MODE.PRACTICE_MODE],
    },
    'scheduleSettings.isPublished': true,
  };

  if (searchQuery && searchQuery.trim()) {
    const searchPattern = searchQuery.trim();
    query.$or = [
      { 'details.title': { $regex: searchPattern, $options: 'i' } },
      { mode: { $regex: searchPattern, $options: 'i' } },
    ];
  }

  // if (startDate && endDate) {
  //   const start = moment(startDate).toDate();
  //   const end = moment(endDate).toDate();

  //   query.$and = [
  //     {
  //       $or: [
  //         {
  //           $and: [
  //             {
  //               $or: [
  //                 { 'scheduleSettings.startDate': { $lte: end } },
  //                 { 'scheduleSettings.startDate': { $exists: false } },
  //               ],
  //             },
  //             {
  //               $or: [
  //                 { 'scheduleSettings.endDate': { $gte: start } },
  //                 { 'scheduleSettings.endDate': { $exists: false } },
  //               ],
  //             },
  //           ],
  //         },
  //         {
  //           $and: [
  //             { 'scheduleSettings.startDate': { $exists: false } },
  //             { 'scheduleSettings.endDate': { $exists: false } },
  //           ],
  //         },
  //       ],
  //     },
  //   ];
  // }

  if (startDate && endDate) {
    query['scheduleSettings.startDate'] = {
      $gte: moment(startDate).toDate(),
      $lte: moment(endDate).toDate(),
    };
    // query['createdAt'] = {
    //   $gte: moment(startDate).toDate(),
    //   $lte: moment(endDate).toDate(),
    // };
  }
  //commented becuase we need to show all teacher created quizzes in teacher dashboard
  // if (isClassTeacher) {
  //   query['metaData.grade'] = grade;
  //   query['metaData.division'] = {
  //     $in: Array.isArray(division) ? division : [division],
  //   };
  //   query['metaData.subject'] = { $in: subjects };
  // } else {
  //   query['metaData.subject'] = { $in: subjects };
  //   query['userInfo.createdBy'] = etherId;
  // }
  console.log('query', query);
  const [result] = await Quiz.aggregate([
    { $match: query },
    {
      $facet: {
        quizzes: [
          { $sort: { [sortField]: sortDirection } },
          { $skip: skip },
          { $limit: limit },
        ],
        totalCount: [{ $count: 'count' }],
        stats: [
          {
            $group: {
              _id: {
                mode: '$mode',
                status: '$status',
              },
              count: { $sum: 1 },
            },
          },
        ],
      },
    },
  ]);

  const quizzes = result.quizzes || [];
  const totalCount = result.totalCount[0]?.count || 0;
  const statsAggregation = result.stats || [];

  const stats: Record<string, Record<string, number>> = {
    [QUIZ_MODE.QUICK_QUIZ]: {
      [QUIZ_STATUS.PENDING]: 0,
      [QUIZ_STATUS.APPROVED]: 0,
      [QUIZ_STATUS.REJECTED]: 0,
    },
    [QUIZ_MODE.UNIT_TEST]: {
      [QUIZ_STATUS.PENDING]: 0,
      [QUIZ_STATUS.APPROVED]: 0,
      [QUIZ_STATUS.REJECTED]: 0,
    },
    [QUIZ_MODE.PRACTICE_MODE]: {
      [QUIZ_STATUS.PENDING]: 0,
      [QUIZ_STATUS.APPROVED]: 0,
      [QUIZ_STATUS.REJECTED]: 0,
    },
  };

  statsAggregation.forEach(
    (item: { _id: { mode: string; status: string }; count: number }) => {
      const mode = item._id.mode;
      const status = item._id.status;
      if (stats[mode] && stats[mode][status] !== undefined) {
        stats[mode][status] = item.count;
      }
    }
  );

  return {
    quizzes,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    totalCount,
    limit,
    stats,
  };
};

export const getSubjectWiseTotalAverageScore = async ({
  school,
  curriculum,
  grade,
  division,
  startDate,
  endDate,
  subject,
}: {
  school: string;
  curriculum: string;
  grade: string;
  division: string;
  startDate?: string;
  endDate?: string;
  subject?: string;
}) => {
  const filter: Record<string, any> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'scheduleSettings.isPublished': true,
    mode: { $ne: QUIZ_MODE.PRACTICE_MODE },
    status: QUIZ_STATUS.APPROVED as string,
    'metaData.division': {
      $in: Array.isArray(division) ? division : [division],
    },
  };

  if (startDate) {
    filter['scheduleSettings.startDate'] = {
      $gte: moment(startDate).toDate(),
    };
  }
  if (endDate) {
    filter['scheduleSettings.endDate'] = {
      $lte: moment(endDate).toDate(),
    };
  }

  // Exclude status and scheduleSettings.startDate filters for Practice Mode quizzes
  // Only apply these filters when mode is NOT Practice Mode
  // const nonPracticeBranch: Record<string, any> = {
  //   mode: { $ne: QUIZ_MODE.PRACTICE_MODE },
  //   status: QUIZ_STATUS.APPROVED as string,
  // };
  // if (startDate) {
  //   nonPracticeBranch['scheduleSettings.startDate'] = {
  //     $gte: moment(startDate).toDate(),
  //   };
  // }
  // if (endDate) {
  //   nonPracticeBranch['scheduleSettings.startDate'] = {
  //     $lte: moment(endDate).toDate(),
  //   };
  // }

  // filter.$or = [nonPracticeBranch, { mode: QUIZ_MODE.PRACTICE_MODE }];

  if (subject) {
    filter['metaData.subject'] = subject;
  }

  const subjectWiseTotalAverageScore = await Quiz.aggregate([
    {
      $lookup: {
        from: 'studentattempts',
        localField: '_id',
        foreignField: 'quizId',
        as: 'studentAttempts',
      },
    },
    // { $unwind: '$studentAttempts' },
    {
      $match: filter,
    },
    {
      $group: {
        _id: '$metaData.subject',
        average: {
          $avg: {
            $multiply: [
              {
                $divide: [
                  { $arrayElemAt: ['$studentAttempts.scoring.totalPoints', 0] },
                  { $arrayElemAt: ['$studentAttempts.scoring.maxPoints', 0] },
                ],
              },
              100,
            ],
          },
        },
        totalQuizzes: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        subject: '$_id',
        average: 1,
        totalQuizzes: 1,
        totalAverage: 1,
      },
    },
  ]);

  return subjectWiseTotalAverageScore;
};

export const getStudentPerformance = async ({
  school,
  curriculum,
  grade,
  division,
  startDate,
  endDate,
  subject,
  pageNumber = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limitNumber = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  quizId,
  studentName,
  skipPagination = false,
  showPracticeMode = false,
  teacherAnalysisMode,
}: {
  school: string;
  curriculum: string;
  grade: string;
  division: string;
  startDate?: string;
  endDate?: string;
  subject?: string;
  pageNumber: number;
  limitNumber: number;
  quizId?: string;
  studentName?: string;
  skipPagination?: boolean;
  showPracticeMode?: boolean;
  teacherAnalysisMode?: string;
}) => {
  const filter: Record<string, unknown> = {
    'scheduleSettings.isPublished': true,
    status: QUIZ_STATUS.APPROVED as string,
  };
  if (school?.trim()) {
    filter['metaData.school'] = school.trim();
  }
  if (curriculum?.trim()) {
    filter['metaData.curriculum'] = curriculum.trim();
  }

  if (teacherAnalysisMode === 'class') {
    if (grade?.trim()) {
      filter['metaData.grade'] = grade.trim();
    }
    if (division?.trim()) {
      filter['metaData.division'] = {
        $in: [division.trim()],
      };
    }
  }

  const timeFilter: Record<string, unknown> = {};
  if (startDate) {
    timeFilter['scheduleSettings.startDate'] = {
      $gte: moment(startDate).toDate(),
    };
  }
  if (endDate) {
    timeFilter['scheduleSettings.startDate'] = {
      ...(timeFilter['scheduleSettings.startDate'] as Record<string, unknown>),
      $lte: moment(endDate).toDate(),
    };
  }
  filter['mode'] = showPracticeMode
    ? {
        $in: [
          QUIZ_MODE.UNIT_TEST,
          QUIZ_MODE.QUICK_QUIZ,
          QUIZ_MODE.PRACTICE_MODE,
        ],
      }
    : { $ne: QUIZ_MODE.PRACTICE_MODE };
  Object.assign(filter, timeFilter);

  if (subject) {
    filter['metaData.subject'] = subject;
  }
  if (quizId) {
    filter['_id'] = new mongoose.Types.ObjectId(quizId);
  }

  console.log(JSON.stringify(filter, null, 2), '---1-');
  const scopedQuizIds = await Quiz.find(filter).distinct('_id');
  if (scopedQuizIds.length === 0) {
    return {
      data: [],
      pagination: skipPagination
        ? undefined
        : {
            currentPage: pageNumber,
            totalPages: 0,
            totalCount: 0,
            limit: limitNumber,
          },
    };
  }

  const studentAttemptsFilter: Record<string, unknown> = {
    status: STUDENT_ATTEMPT_STATUS.COMPLETED as string,
  };

  if (studentName) {
    studentAttemptsFilter['studentInfo.name'] = {
      $regex: `^${studentName}`,
      $options: 'i',
    };
  }
  console.log(filter);
  // Build common pipeline stages
  const commonStages: mongoose.PipelineStage[] = [
    {
      $lookup: {
        from: 'studentattempts',
        localField: '_id',
        foreignField: 'quizId',
        as: 'studentAttempts',
        pipeline: [
          {
            $match: studentAttemptsFilter,
          },
        ],
      },
    },
    {
      $unwind: {
        path: '$studentAttempts',
        // preserveNullAndEmptyArrays: true,
      },
    },
    {
      $match: filter,
    },
    {
      $group: {
        _id: '$studentAttempts.studentInfo.etherId',
        name: { $first: '$studentAttempts.studentInfo.name' },
        etherId: { $first: '$studentAttempts.studentInfo.etherId' },
        attemptedQuizIds: { $addToSet: '$_id' },
        totalScore: { $sum: '$studentAttempts.scoring.totalPoints' },
        totalMaxScore: { $sum: '$studentAttempts.scoring.maxPoints' },
        totalCorrectAnswers: {
          $sum: '$studentAttempts.scoring.correctAnswers',
        },
        totalAverageScore: {
          $avg: {
            $multiply: [
              {
                $divide: [
                  '$studentAttempts.scoring.totalPoints',
                  '$studentAttempts.scoring.maxPoints',
                ],
              },
              100,
            ],
          },
        },
        // totalQuizzes: { $sum: 1 },
      },
    },
    {
      $sort: {
        totalAverageScore: -1,
      },
    },
    {
      $addFields: {
        totalAttemptedQuizzes: { $size: '$attemptedQuizIds' },
      },
    },
    {
      $project: {
        _id: 0,
        attemptedQuizIds: 0,
      },
    },
  ];

  let result;
  let totalCount = 0;
  let data: unknown[] = [];

  if (skipPagination) {
    // When exporting, get all data without pagination
    data = await Quiz.aggregate([...commonStages]);
    totalCount = data.length;
    console.log(JSON.stringify(data, null, 2), '--3--');
  } else {
    // When paginating, use $facet to get both count and paginated data

    result = await Quiz.aggregate([
      ...commonStages,
      {
        $facet: {
          metadata: [{ $count: 'totalCount' }],
          data: [
            { $skip: (pageNumber - 1) * limitNumber },
            { $limit: limitNumber },
          ],
        },
      },
    ]);
    console.log(JSON.stringify(result, null, 2), '--2--');

    totalCount = result[0]?.metadata[0]?.totalCount || 0;
    data = result[0]?.data || [];
  }

  const totalPages = skipPagination ? 1 : Math.ceil(totalCount / limitNumber);
  const studentEtherIds = (data as { etherId?: string }[])
    .map(row => row.etherId?.trim())
    .filter((etherId): etherId is string => Boolean(etherId));
  if (studentEtherIds.length > 0) {
    const attemptedCountByStudent = await getUniqueAttemptedQuizCountsByStudent(
      {
        quizIds: scopedQuizIds,
        studentEtherIds,
      }
    );
    data = (
      data as {
        etherId: string;
        totalAttemptedQuizzes?: number;
      }[]
    ).map(row => ({
      ...row,
      totalAttemptedQuizzes:
        attemptedCountByStudent.get(String(row.etherId)) ?? 0,
    }));
  }

  return {
    data,
    pagination: skipPagination
      ? undefined
      : {
          currentPage: pageNumber,
          totalPages,
          totalCount,
          limit: limitNumber,
        },
  };
};

export const getStudentQuizsOverview = async ({
  quizTitle,
  school,
  curriculum,
  grade,
  division,
  subject,
  studentEtherId,
  startDate,
  endDate,
  page,
  limit,
  gradeQuery,
  divisionQuery,
  skipPagination = false,
  showPracticeMode = false,
}: {
  quizTitle?: string;
  school: string;
  curriculum: string;
  grade: string;
  division: string;
  subject?: string;
  studentEtherId?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
  gradeQuery?: string;
  divisionQuery?: string;
  skipPagination?: boolean;
  showPracticeMode?: boolean;
}) => {
  const startDateObj = moment(startDate).toDate();
  const endDateObj = moment(endDate).toDate();
  const previousStartDate = moment(startDateObj).subtract(7, 'days').toDate();
  const previousEndDate = moment(endDateObj).subtract(7, 'days').toDate();

  const filter: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': division,
    'scheduleSettings.isPublished': true,
    status: QUIZ_STATUS.APPROVED as string,
  };

  const timeFilter: Record<string, unknown> = {};

  if (startDate) {
    timeFilter['scheduleSettings.startDate'] = {
      $gte: moment(startDate).toDate(),
    };
  }
  if (endDate) {
    timeFilter['scheduleSettings.endDate'] = {
      $lte: moment(endDate).toDate(),
    };
  }
  const orFilter: Record<string, unknown>[] = [
    {
      mode: { $ne: QUIZ_MODE.PRACTICE_MODE },
      status: QUIZ_STATUS.APPROVED as string,
      ...timeFilter,
    },
  ];
  if (showPracticeMode) {
    // Practice Mode has only startDate, no endDate — filter by startDate only when provided
    const practiceModeBranch: Record<string, unknown> = {
      mode: QUIZ_MODE.PRACTICE_MODE,
    };
    if (startDate) {
      practiceModeBranch['scheduleSettings.startDate'] = {
        $gte: moment(startDate).toDate(),
      };
    }
    orFilter.push(practiceModeBranch);
  }
  filter.$or = orFilter;

  if (gradeQuery) {
    filter['metaData.grade'] = gradeQuery;
  }
  if (divisionQuery) {
    filter['metaData.division'] = divisionQuery;
  }

  const previousWeekFilter: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': gradeQuery || grade,
    'metaData.division': divisionQuery || division,
    $or: [
      {
        mode: { $ne: QUIZ_MODE.PRACTICE_MODE },
        status: QUIZ_STATUS.APPROVED as string,
        'scheduleSettings.startDate': {
          $gte: previousStartDate,
          $lte: previousEndDate,
        },
      },
      // {
      //   mode: QUIZ_MODE.PRACTICE_MODE,
      // },
    ],
  };

  if (subject) {
    filter['metaData.subject'] = subject;
  }
  const studentAttemptsFilter: Record<string, unknown> = {};

  studentAttemptsFilter['status'] = STUDENT_ATTEMPT_STATUS.COMPLETED as string;

  if (studentEtherId) {
    studentAttemptsFilter['studentInfo.etherId'] = studentEtherId;
  }

  if (quizTitle) {
    //TODO: improve this regex to match the quiz title exactly
    filter['details.title'] = {
      $regex: `^${quizTitle}`,
      $options: 'i',
    };
  }
  const skip = skipPagination ? 0 : (page - 1) * limit;

  const percentageExpression = {
    $multiply: [
      {
        $divide: [
          '$studentAttempts.scoring.totalPoints',
          '$studentAttempts.scoring.maxPoints',
        ],
      },
      100,
    ],
  };

  const baseStages = [
    {
      $lookup: {
        from: 'studentattempts',
        localField: '_id',
        foreignField: 'quizId',
        as: 'studentAttempts',
        pipeline: [
          {
            $match: studentAttemptsFilter,
          },
        ],
      },
    },
    {
      $match: filter,
    },
    {
      $unwind: {
        path: '$studentAttempts',
        preserveNullAndEmptyArrays: true, // if we want to include the quizzes that are not attempted by the student
      },
    },
  ];

  // Build data pipeline stages conditionally based on skipPagination
  const dataPipelineStages: any[] = [
    {
      $group: {
        _id: '$_id',
        // quiz: { $first: '$$ROOT' },
        mode: { $first: '$mode' },
        topic: { $first: '$details.topic' },
        title: { $first: '$details.title' },
        endDate: { $first: '$scheduleSettings.endDate' },
        subject: { $first: '$metaData.subject' },
        attemptNumber: { $first: '$studentAttempts.attemptNumber' },
        totalTimeSpent: {
          $first: '$studentAttempts.timing.totalTimeSpent',
        },
        classes: { $first: '$metaData.grade' },
        division: { $first: '$metaData.division' },
        curriculum: { $first: '$metaData.curriculum' },
        averageScore: {
          $avg: percentageExpression,
        },
      },
    },
    {
      $project: {
        _id: 1,
        mode: 1,
        topic: 1,
        title: 1,
        endDate: 1,
        subject: 1,
        attemptNumber: { $ifNull: ['$attemptNumber', 0] },
        totalTimeSpent: { $ifNull: ['$totalTimeSpent', 0] },
        classes: { $ifNull: ['$classes', null] },
        division: { $ifNull: ['$division', null] },
        curriculum: { $ifNull: ['$curriculum', null] },
        averageScore: { $ifNull: ['$averageScore', 0] },
      },
    },
    {
      $sort: {
        endDate: 1,
      },
    },
  ];

  // Only add skip and limit if not exporting
  if (!skipPagination) {
    dataPipelineStages.push({ $skip: skip });
    dataPipelineStages.push({ $limit: limit });
  }

  const result = await Quiz.aggregate([
    ...baseStages,
    {
      $facet: {
        data: dataPipelineStages,
        metadata: [
          {
            $group: {
              _id: '$_id',
            },
          },
          { $count: 'total' },
        ],
        attemptedCount: [
          {
            $match: {
              studentAttempts: { $ne: null },
            },
          },
          ...(showPracticeMode
            ? []
            : [{ $match: { mode: { $ne: QUIZ_MODE.PRACTICE_MODE } } }]),
          { $count: 'total' },
        ],
        overallAverage: [
          {
            $group: {
              _id: null,
              averageScore: {
                $avg: percentageExpression,
              },
            },
          },
        ],
      },
    },
  ]);

  const quizOverview = result[0]?.data || [];
  const total = result[0]?.metadata[0]?.total || 0;
  const attemptedCount = result[0]?.attemptedCount?.[0]?.total || 0;
  const currentOverallAverage =
    result[0]?.overallAverage?.[0]?.averageScore ?? 0;

  const previousWeekAverageResult = await Quiz.aggregate([
    ...baseStages.map(stage => {
      if ('$match' in stage) {
        return { $match: previousWeekFilter };
      }
      return stage;
    }),
    {
      $group: {
        _id: null,
        averageScore: {
          $avg: percentageExpression,
        },
      },
    },
  ]);

  const previousWeekAverage = previousWeekAverageResult[0]?.averageScore ?? 0;

  const totalPages = skipPagination ? 1 : Math.ceil(total / limit);

  return {
    data: quizOverview,
    pagination: skipPagination
      ? undefined
      : {
          currentPage: page,
          totalPages,
          totalItems: total,
          itemsPerPage: limit,
        },
    attemptedCount,
    totalQuizzes: total,
    overallAverageScore: {
      current: currentOverallAverage,
      previousWeek: previousWeekAverage,
      change: currentOverallAverage - previousWeekAverage,
    },
  };
};

export const getQuizDetails = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  dateRange?: { from: Date; to: Date }
) => {
  const query: Record<string, unknown> = {
    'metaData.school': school,
    'metaData.curriculum': curriculum,
    'metaData.grade': grade,
    'metaData.division': { $in: division },
    'scheduleSettings.isPublished': true,
    status: QUIZ_STATUS.APPROVED as string,
  };

  if (dateRange) {
    query['scheduleSettings.startDate'] = {
      $gte: dateRange.from,
      $lte: dateRange.to,
    };
  }

  return await Quiz.find(query).select('mode details').lean();
};

export const getQuizsOverviewWithStudentID = async ({
  studentEtherId,
  quizId,
  page = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
}: {
  studentEtherId: string;
  quizId?: string;
  page: number;
  limit: number;
}) => {
  if (!quizId) {
    throw new AppError('Quiz ID is required', 400);
  }

  const skip = (page - 1) * limit;

  // Get total count of questions for this quiz
  const total = await Question.countDocuments({
    quizId: new mongoose.Types.ObjectId(quizId),
  });

  const totalPages = Math.ceil(total / limit);

  const pipeline = [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(quizId),
      },
    },
    {
      $lookup: {
        from: 'studentattempts',
        localField: '_id',
        foreignField: 'quizId',
        as: 'studentAttempts',
        pipeline: [
          {
            $match: {
              'studentInfo.etherId': studentEtherId,
            },
          },
        ],
      },
    },
    {
      $match: {
        studentAttempts: { $ne: [] },
      },
    },
    {
      $lookup: {
        from: 'questions',
        localField: '_id',
        foreignField: 'quizId',
        as: 'questions',
        pipeline: [
          {
            $sort: { createdAt: 1 },
          },
          {
            $skip: skip,
          },
          {
            $limit: limit,
          },
        ],
      },
    },
    {
      $unwind: {
        path: '$studentAttempts',
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $project: {
        quizDetails: {
          _id: '$_id',
          mode: '$mode',
          details: '$details',
        },
        studentDetails: {
          etherId: '$studentAttempts.studentInfo.etherId',
          name: '$studentAttempts.studentInfo.name',
          submittedAt: '$studentAttempts.metadata.submittedAt',
          totalTimeSpent: '$studentAttempts.timing.totalTimeSpent',
          scoring: '$studentAttempts.scoring',
          attemptNumber: '$studentAttempts.attemptNumber',
        },
        questions: '$questions',
        responses: '$studentAttempts.responses',
      },
    },
    {
      $project: {
        quizDetails: 1,
        studentDetails: 1,
        mappedQuestions: {
          $map: {
            input: '$questions',
            as: 'question',
            in: {
              $let: {
                vars: {
                  response: {
                    $arrayElemAt: [
                      {
                        $filter: {
                          input: '$responses',
                          as: 'resp',
                          cond: {
                            $or: [
                              { $eq: ['$$resp.questionId', '$$question._id'] },
                              {
                                $eq: [
                                  { $toString: '$$resp.questionId' },
                                  { $toString: '$$question._id' },
                                ],
                              },
                            ],
                          },
                        },
                      },
                      0,
                    ],
                  },
                },
                in: {
                  questionId: { $toString: '$$question._id' },
                  questionType: '$$question.type', // ← add type so UI knows how to render
                  questionTitle: {
                    $ifNull: [
                      '$$question.questionObject.question', // mcq / regular types
                      {
                        $ifNull: [
                          '$$question.questionObject.title', // match_the_following / fill_in_the_blanks title
                          null,
                        ],
                      },
                    ],
                  },
                  // --- match_the_following fields ---
                  leftColumn: {
                    $cond: {
                      if: { $eq: ['$$question.type', 'match_the_following'] },
                      then: '$$question.questionObject.leftColumn',
                      else: '$$REMOVE',
                    },
                  },
                  rightColumn: {
                    $cond: {
                      if: { $eq: ['$$question.type', 'match_the_following'] },
                      then: '$$question.questionObject.rightColumn',
                      else: '$$REMOVE',
                    },
                  },
                  // --- fill_in_the_blanks fields ---
                  sentence: {
                    $cond: {
                      if: { $eq: ['$$question.type', 'fill_in_the_blanks'] },
                      then: '$$question.questionObject.sentence',
                      else: '$$REMOVE',
                    },
                  },
                  blanks: {
                    $cond: {
                      if: { $eq: ['$$question.type', 'fill_in_the_blanks'] },
                      then: '$$question.questionObject.blanks',
                      else: '$$REMOVE',
                    },
                  },
                  // --- shared fields ---
                  studentAnswer: {
                    $ifNull: ['$$response.studentAnswer', null],
                  },
                  mark: {
                    $ifNull: ['$$response.point', 0],
                  },
                  isCorrect: {
                    $ifNull: ['$$response.isCorrect', false],
                  },
                  questionTimeSpent: {
                    $ifNull: ['$$response.questionTimeSpent', 0],
                  },
                },
              },
            },
          },
        },
        averageScore: {
          $multiply: [
            {
              $divide: [
                '$studentDetails.scoring.totalPoints',
                '$studentDetails.scoring.maxPoints',
              ],
            },
            100,
          ],
        },
      },
    },
    {
      $project: {
        quizDetails: 1,
        studentDetails: 1,
        questions: '$mappedQuestions',
        averageScore: 1,
      },
    },
    {
      $sort: {
        'quizDetails.scheduleSettings.endDate': -1,
      },
    },
  ];
  // console.log(JSON.stringify(pipeline, null, 2));
  const result = await Quiz.aggregate(
    pipeline as unknown as mongoose.PipelineStage[]
  );

  return {
    quizData: result[0] || null,
    pagination: {
      currentPage: page,
      totalPages,
      totalItems: total,
      itemsPerPage: limit,
    },
  };
};

export const getQuizzesByIds = async (quizIds: string[]) => {
  return await Quiz.find({
    _id: { $in: quizIds },
  })
    .select('mode details')
    .lean();
};

export const getPracticeModeQuizByReferenceQuizId = async (
  referenceQuizId: string
) =>
  await Quiz.findOne({
    mode: 'Practice Mode',
    referenceQuizId: new mongoose.Types.ObjectId(referenceQuizId),
  }).lean();

export const updateQuizSummary = async (quizId: string, summary: string) => {
  return await Quiz.findByIdAndUpdate(
    quizId,
    { summary },
    { new: true }
  ).lean();
};

export const updateQuizData = async (quizId: string, data: any) => {
  return await Quiz.findByIdAndUpdate(
    quizId,
    { $set: data },
    { new: true }
  ).lean();
};

export const getQuizTitle = async (quizId: string): Promise<string | null> => {
  const quiz = await Quiz.findById(quizId).select('details.title').lean();
  return quiz?.details?.title ?? null;
};
