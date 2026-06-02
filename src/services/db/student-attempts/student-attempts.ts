import axios from 'axios';
import mongoose from 'mongoose';
import moment from 'moment';
import StudentAttempt from '../../../models/db/student-attempts-model.js';
import { getQuizTitle } from '../quiz/quiz-service.js';
import Question from '../../../models/db/questions-model.js';
import Quiz from '../../../models/db/quiz-model.js';
import { STUDENT_ATTEMPT_STATUS } from '../../../utils/constants/question.js';
import { UpsertStudentAttemptParams } from '../../../types/student-attempt.js';
import { QUIZ_MODE, QUIZ_STATUS } from '../../../utils/constants/quiz.js';
import {
  getDefaultAdaptiveState,
  applyCompletedSetsToAdaptiveState,
  DEFAULT_SET_SIZE,
  getSetsServedInPool,
  resetPoolStateForRestart,
  type PracticeAdaptiveState,
  type DifficultyLevel,
  type PoolLevel,
  type PracticeSetAssignments,
} from './adaptive-practice.js';

const PRACTICE_SET_COMPOSITION_BY_POOL: Record<
  PoolLevel,
  { easy: number; medium: number; hard: number }
> = {
  1: { easy: 7, medium: 2, hard: 1 },
  2: { easy: 1, medium: 7, hard: 2 },
  3: { easy: 2, medium: 1, hard: 7 },
} as const;

type PoolBuckets = Record<DifficultyLevel, string[]>;

function toObjectIds(ids: string[]): mongoose.Types.ObjectId[] {
  return ids
    .filter(mongoose.Types.ObjectId.isValid)
    .map(id => new mongoose.Types.ObjectId(id));
}

async function ensurePracticeSetAssignments(
  quizId: string,
  state: PracticeAdaptiveState
): Promise<PracticeAdaptiveState> {
  const pools: PoolLevel[] = [1, 2, 3];
  const existing = state.setAssignments;
  if (
    existing &&
    pools.every(
      pool => Array.isArray(existing[pool]) && existing[pool].length >= 6
    )
  ) {
    return state;
  }

  const questions = await Question.find({
    quizId,
    poolLevel: { $in: pools },
  })
    .sort({ createdAt: 1 })
    .select('_id poolLevel difficultyLevel')
    .lean();

  const bucketsByPool: Record<PoolLevel, PoolBuckets> = {
    1: { easy: [], medium: [], hard: [] },
    2: { easy: [], medium: [], hard: [] },
    3: { easy: [], medium: [], hard: [] },
  };

  for (const q of questions) {
    const pool = q.poolLevel as PoolLevel;
    const difficulty = q.difficultyLevel as DifficultyLevel;
    if (
      (pool === 1 || pool === 2 || pool === 3) &&
      (difficulty === 'easy' ||
        difficulty === 'medium' ||
        difficulty === 'hard')
    ) {
      bucketsByPool[pool][difficulty].push(q._id.toString());
    }
  }

  const setAssignments: PracticeSetAssignments = {
    1: [],
    2: [],
    3: [],
  };

  for (const pool of pools) {
    const composition = PRACTICE_SET_COMPOSITION_BY_POOL[pool];
    const buckets: PoolBuckets = {
      easy: [...bucketsByPool[pool].easy],
      medium: [...bucketsByPool[pool].medium],
      hard: [...bucketsByPool[pool].hard],
    };

    for (let set = 0; set < 6; set++) {
      const currentSet: string[] = [];
      const takePreferred = (difficulty: DifficultyLevel, count: number) => {
        const available = buckets[difficulty];
        const take = Math.min(count, available.length);
        for (let i = 0; i < take; i++) {
          const id = available.shift();
          if (id) currentSet.push(id);
        }
      };

      takePreferred('easy', composition.easy);
      takePreferred('medium', composition.medium);
      takePreferred('hard', composition.hard);

      while (currentSet.length < DEFAULT_SET_SIZE) {
        let picked: string | undefined;
        const refillOrder: DifficultyLevel[] = ['easy', 'medium', 'hard'];
        refillOrder.sort(
          (a: DifficultyLevel, b: DifficultyLevel) =>
            buckets[b].length - buckets[a].length
        );
        for (const difficulty of refillOrder) {
          const candidate = buckets[difficulty].shift();
          if (candidate) {
            picked = candidate;
            break;
          }
        }
        if (!picked) break;
        currentSet.push(picked);
      }

      setAssignments[pool].push(currentSet);
    }
  }

  state.setAssignments = setAssignments;
  return state;
}

async function selectNextPracticeQuestionIds(
  quizId: string,
  state: PracticeAdaptiveState
): Promise<{ ids: mongoose.Types.ObjectId[]; state: PracticeAdaptiveState }> {
  await ensurePracticeSetAssignments(quizId, state);
  const poolLevel = state.currentPoolLevel || 1;
  const currentSetIndex = getSetsServedInPool(state, poolLevel);
  const selectedSet =
    state.setAssignments?.[poolLevel]?.[currentSetIndex] || [];
  const ids = toObjectIds(selectedSet);
  return { ids, state };
}

function totalTimeFromResponses(
  responses: Array<{ questionTimeSpent?: number }> | null | undefined
): number {
  return (responses ?? []).reduce(
    (sum, r) => sum + (Number(r?.questionTimeSpent) || 0),
    0
  );
}

async function isPracticeModeQuiz(
  quizId: string | mongoose.Types.ObjectId
): Promise<boolean> {
  const quiz = await Quiz.findById(quizId).select('mode').lean();
  return quiz?.mode === QUIZ_MODE.PRACTICE_MODE;
}

/** Practice Mode: total time = sum of per-question times (ignores client session total). */
export const persistPracticeModeTotalTime = async (
  quizId: string | mongoose.Types.ObjectId,
  etherId: string
) => {
  if (!(await isPracticeModeQuiz(quizId))) {
    return null;
  }

  const attempt = await StudentAttempt.findOne({
    quizId,
    'studentInfo.etherId': etherId,
  })
    .select('responses')
    .lean();

  if (!attempt) {
    return null;
  }

  const total = totalTimeFromResponses(
    attempt.responses as Array<{ questionTimeSpent?: number }>
  );

  return StudentAttempt.findOneAndUpdate(
    { quizId, 'studentInfo.etherId': etherId },
    { $set: { 'timing.totalTimeSpent': total } },
    { new: true }
  );
};

async function finalizeAttemptAfterUpsert(
  attempt: Awaited<ReturnType<typeof StudentAttempt.findOneAndUpdate>> | null,
  quizId: string | mongoose.Types.ObjectId,
  etherId: string,
  status: string
) {
  if (status !== STUDENT_ATTEMPT_STATUS.COMPLETED) {
    return attempt;
  }
  return (await persistPracticeModeTotalTime(quizId, etherId)) ?? attempt;
}

export const upsertStudentAttempt = async (
  params: UpsertStudentAttemptParams
) => {
  const {
    quizId,
    questionId,
    studentInfo,
    response,
    status,
    totalTimeSpent,
    totalQuestions,
  } = params;

  const isCompleting = status === STUDENT_ATTEMPT_STATUS.COMPLETED;
  const practiceCompleting = isCompleting && (await isPracticeModeQuiz(quizId));

  const existingAttempt = await StudentAttempt.findOne({
    quizId,
    'studentInfo.etherId': studentInfo.etherId,
  });

  if (existingAttempt) {
    const existingResponseIndex = existingAttempt.responses.findIndex(
      (r: { questionId: mongoose.Types.ObjectId }) =>
        r.questionId.toString() === questionId.toString()
    );

    const wasAlreadyAnswered = existingResponseIndex !== -1;
    const previousResponse = wasAlreadyAnswered
      ? existingAttempt.responses[existingResponseIndex]
      : null;

    let correctDelta = 0;
    let incorrectDelta = 0;
    let answeredDelta = 0;

    if (wasAlreadyAnswered && previousResponse) {
      if (previousResponse.isCorrect !== response.isCorrect) {
        if (response.isCorrect) {
          correctDelta = 1;
          incorrectDelta = -1;
        } else {
          correctDelta = -1;
          incorrectDelta = 1;
        }
      }
    } else {
      correctDelta = response.isCorrect ? 1 : 0;
      incorrectDelta = response.isCorrect ? 0 : 1;
      answeredDelta = 1;
    }

    const updateOps: Record<string, any> = {
      $set: {
        status,
        'timing.endTime': new Date(),
        'metadata.submittedAt':
          status === STUDENT_ATTEMPT_STATUS.COMPLETED ? new Date() : null,
      },
      $inc: {
        'scoring.answeredQuestions': answeredDelta,
        'scoring.correctAnswers': correctDelta,
        'scoring.incorrectAnswers': incorrectDelta,
        'scoring.totalPoints': correctDelta,
      },
    };

    if (!practiceCompleting) {
      updateOps.$set['timing.totalTimeSpent'] = totalTimeSpent;
    }

    if (wasAlreadyAnswered) {
      updateOps.$set['responses.$[elem]'] = response;

      const attempt = await StudentAttempt.findOneAndUpdate(
        {
          quizId,
          'studentInfo.etherId': studentInfo.etherId,
        },
        updateOps,
        {
          new: true,
          arrayFilters: [{ 'elem.questionId': questionId }],
        }
      );
      return finalizeAttemptAfterUpsert(
        attempt,
        quizId,
        studentInfo.etherId,
        status
      );
    } else {
      updateOps.$push = { responses: response };

      const attempt = await StudentAttempt.findOneAndUpdate(
        {
          quizId,
          'studentInfo.etherId': studentInfo.etherId,
        },
        updateOps,
        { new: true }
      );
      return finalizeAttemptAfterUpsert(
        attempt,
        quizId,
        studentInfo.etherId,
        status
      );
    }
  } else {
    const created = await StudentAttempt.create({
      quizId,
      studentInfo,
      attemptNumber: 1,
      status,
      timing: {
        startTime: new Date(),
        endTime: new Date(),
        totalTimeSpent: practiceCompleting ? 0 : totalTimeSpent,
      },
      responses: [response],
      scoring: {
        totalQuestions,
        maxPoints: totalQuestions,
        answeredQuestions: 1,
        correctAnswers: response.isCorrect ? 1 : 0,
        incorrectAnswers: response.isCorrect ? 0 : 1,
        totalPoints: response.isCorrect ? 1 : 0,
      },
      metadata: {
        submittedAt:
          status === STUDENT_ATTEMPT_STATUS.COMPLETED ? new Date() : null,
      },
    });
    return finalizeAttemptAfterUpsert(
      created,
      quizId,
      studentInfo.etherId,
      status
    );
  }
};

export const updateStudentAttemptCount = async (
  quizId: string,
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string
) => {
  const studentAttempt = await StudentAttempt.findOneAndUpdate(
    {
      quizId,
      'studentInfo.etherId': etherId,
      'studentInfo.school': school,
      'studentInfo.curriculum': curriculum,
      'studentInfo.grade': grade,
      'studentInfo.division': division,
    },
    {
      $inc: { attemptNumber: 1 },
      $set: {
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        'timing.endTime': new Date(),
        'metadata.submittedAt': new Date(),
      },
    },
    { new: true }
  );
  if (!studentAttempt) {
    return studentAttempt;
  }
  return (
    (await persistPracticeModeTotalTime(quizId, etherId)) ?? studentAttempt
  );
};

export const updateStudentAttemptStatus = async (
  quizId: string,
  etherId: string,
  status: string
) => {
  // Guard: avoid marking COMPLETED when we have no per-question responses
  // but scoring indicates answered questions. This prevents analytics
  // (question-accuracy) from ending up with unusable data.
  if (status === STUDENT_ATTEMPT_STATUS.COMPLETED) {
    const existing = await StudentAttempt.findOne({
      quizId,
      'studentInfo.etherId': etherId,
    }).select('responses scoring');

    const responsesCount = (existing?.responses ?? []).length;
    const answeredQuestions = existing?.scoring?.answeredQuestions ?? 0;

    if (responsesCount === 0 && answeredQuestions > 0) {
      console.warn(
        '[updateStudentAttemptStatus] Refusing to mark COMPLETED with empty responses',
        {
          quizId,
          etherId,
          scoring: existing?.scoring,
        }
      );
      return existing;
    }
  }

  const updateData: { status: string; 'metadata.submittedAt'?: Date } = {
    status,
  };

  if (status === STUDENT_ATTEMPT_STATUS.COMPLETED) {
    updateData['metadata.submittedAt'] = new Date();
  }

  const studentAttempt = await StudentAttempt.findOneAndUpdate(
    { quizId, 'studentInfo.etherId': etherId },
    { $set: updateData },
    { new: true }
  );

  if (status === STUDENT_ATTEMPT_STATUS.COMPLETED && studentAttempt) {
    return (
      (await persistPracticeModeTotalTime(quizId, etherId)) ?? studentAttempt
    );
  }

  return studentAttempt;
};

export const getStudentAttemptsByQuizId = async (
  quizId: string,
  studentEtherId: string
) =>
  await StudentAttempt.findOne({
    quizId,
    'studentInfo.etherId': studentEtherId,
  }).lean();

export const getStudentScoresByEtherId = async (
  studentEtherId: string,
  academicYear: {
    from: string;
    to: string;
  }
) => {
  const studentScores = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': studentEtherId,
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    {
      $unwind: {
        path: '$quiz',
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $match: {
        'quiz.academicYear.from': academicYear.from,
        'quiz.academicYear.to': academicYear.to,
      },
    },
    {
      $addFields: {
        score: {
          $cond: {
            if: { $gt: ['$scoring.maxPoints', 0] },
            then: {
              $multiply: [
                { $divide: ['$scoring.totalPoints', '$scoring.maxPoints'] },
                100,
              ],
            },
            else: 0,
          },
        },
        subject: '$quiz.metaData.subject',
        quizName: '$quiz.details.title',
        dateOfSubmit: '$metadata.submittedAt', // TODO
      },
    },
    {
      $group: {
        _id: '$subject',
        averageScore: { $avg: '$score' },
        quizAttended: {
          $push: {
            quizName: '$quizName',
            score: '$score',
            dateOfSubmit: '$dateOfSubmit',
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        subject: '$_id',
        averageScore: { $round: ['$averageScore', 2] },
        quizAttended: 1,
      },
    },
    {
      $sort: { subject: 1 },
    },
  ]);

  return studentScores;
};

export const getStudentQuizHoursSpentByEtherId = async (
  etherId: string,
  subject?: string
) => {
  const matchConditions: Record<string, any> = {
    'quiz.mode': { $in: ['Quick Quiz', 'Unit Test', 'Practice Mode'] },
  };

  if (subject) {
    matchConditions['quiz.metaData.subject'] = subject;
  }

  const result = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: matchConditions,
    },
    {
      $group: {
        _id: null,
        totalSeconds: { $sum: '$timing.totalTimeSpent' },
      },
    },
    {
      $project: {
        _id: 0,
        totalSeconds: 1,
        totalHours: { $divide: ['$totalSeconds', 3600] },
      },
    },
  ]);

  return result[0] || { totalSeconds: 0, totalHours: 0 };
};

export const getStudentAverageScoreByEtherId = async (etherId: string) => {
  const result = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: {
        'quiz.mode': { $in: ['Quick Quiz', 'Unit Test'] },
      },
    },
    {
      $group: {
        _id: null,
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
      },
    },
    {
      $project: {
        _id: 0,
        totalPoints: 1,
        maxPoints: 1,
        averageScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            { $divide: ['$totalPoints', '$maxPoints'] },
            // {
            //   $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100],
            // },
            0,
          ],
        },
      },
    },
  ]);
  return result[0] || { totalPoints: 0, maxPoints: 0, averageScore: 0 };
};

export const getStudentAttemptCountByQuizId = async (
  quizId: string,
  studentEtherId: string
) => {
  const result = await StudentAttempt.findOne({
    quizId: quizId,
    'studentInfo.etherId': studentEtherId,
  }).select('attemptNumber');
  return result;
};

export const getQuestionsWithStudentAttempts = async (
  quizId: string,
  studentEtherId: string,
  mode: string,
  _skip: number
) => {
  let practiceQuestionIds: mongoose.Types.ObjectId[] | null = null;
  let practiceAdaptiveState: PracticeAdaptiveState | null = null;
  let poolExhaustedAndReset = false;
  let setsServedInCurrentPool = 0;
  let shouldReturnEmptyPracticeSet = false;

  if (mode === QUIZ_MODE.PRACTICE_MODE) {
    // Load or initialize adaptive state for this student's practice attempt
    const attempt = await StudentAttempt.findOne({
      quizId,
      'studentInfo.etherId': studentEtherId,
    });

    const responses: Array<{ isCorrect: boolean }> =
      (attempt?.responses as any[])?.map(r => ({
        isCorrect: !!r.isCorrect,
      })) || [];

    let adaptiveState: PracticeAdaptiveState = {
      ...getDefaultAdaptiveState(),
      ...(attempt?.adaptiveState as Partial<PracticeAdaptiveState> | undefined),
    };

    // Apply promotions based on fully answered 10-question sets so far
    const evaluation = applyCompletedSetsToAdaptiveState(
      adaptiveState,
      responses
    );
    adaptiveState = evaluation.state;

    if (
      evaluation.shouldResetResponses &&
      attempt &&
      evaluation.exhaustedPoolLevel
    ) {
      // After exhausting 6 failed sets in current pool, clear attempt references
      // only for the current pool and restart that pool from the beginning.
      const exhaustedPoolLevel = evaluation.exhaustedPoolLevel;
      const exhaustedPoolQuestions = await Question.find({
        quizId,
        poolLevel: exhaustedPoolLevel,
      })
        .select('_id')
        .lean();

      const exhaustedPoolQuestionIds = new Set(
        exhaustedPoolQuestions.map(q => q._id.toString())
      );

      // Fallback for legacy data (without poolLevel tagging): previous behavior.
      if (exhaustedPoolQuestionIds.size === 0) {
        attempt.set('responses', []);
      } else {
        const filteredResponses = (attempt.responses || []).filter(
          (response: any) =>
            !exhaustedPoolQuestionIds.has(response.questionId?.toString())
        );
        attempt.set('responses', filteredResponses);
      }

      adaptiveState = resetPoolStateForRestart(
        adaptiveState,
        exhaustedPoolLevel
      );
      adaptiveState.questionsSeen = attempt.responses.length;
      poolExhaustedAndReset = true;
    }

    // Select next block of questions from the appropriate difficulty pool
    const selection = await selectNextPracticeQuestionIds(
      quizId,
      adaptiveState
    );
    practiceQuestionIds = selection.ids;
    practiceAdaptiveState = selection.state;
    if (!practiceQuestionIds.length) {
      shouldReturnEmptyPracticeSet = true;
    }
    setsServedInCurrentPool = getSetsServedInPool(
      practiceAdaptiveState,
      practiceAdaptiveState.currentPoolLevel
    );

    // Persist updated adaptive state for resume capability
    if (attempt) {
      attempt.adaptiveState = selection.state;
      await attempt.save();
    }
  }

  const matchStage: Record<string, any> = {
    quizId: new mongoose.Types.ObjectId(quizId),
  };

  if (mode === QUIZ_MODE.PRACTICE_MODE) {
    if (practiceQuestionIds?.length) {
      matchStage._id = { $in: practiceQuestionIds };
    } else if (shouldReturnEmptyPracticeSet) {
      matchStage._id = { $in: [] };
    }
  }

  const result = await Question.aggregate([
    {
      $match: matchStage,
    },
    ...(mode === QUIZ_MODE.PRACTICE_MODE
      ? []
      : [{ $sort: { createdAt: 1 as const } }]),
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
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: 'studentattempts',
        let: { questionId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$quizId', new mongoose.Types.ObjectId(quizId)] },
                  { $eq: ['$studentInfo.etherId', studentEtherId] },
                ],
              },
            },
          },
          {
            $unwind: {
              path: '$responses',
              preserveNullAndEmptyArrays: false,
            },
          },
          {
            $match: {
              $expr: { $eq: ['$responses.questionId', '$$questionId'] },
            },
          },
          {
            $project: {
              studentAnswer: '$responses.studentAnswer',
              isCorrect: '$responses.isCorrect',
              pointsEarned: '$responses.point',
              timeSpent: '$responses.timeSpent',
              attemptId: '$_id',
              attemptNumber: '$attemptNumber',
              status: '$status',
              timing: '$timing',
              scoring: '$scoring',
              submittedAt: '$metadata.submittedAt',
            },
          },
          { $limit: 1 },
        ],
        as: 'attemptData',
      },
    },
    {
      $unwind: {
        path: '$attemptData',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $sort: { createdAt: 1 },
    },
    {
      $project: {
        _id: 0,
        questionId: '$_id',
        type: 1,
        difficultyLevel: 1,
        poolLevel: 1,
        questionObject: 1,
        materials: 1,
        quizDetails: 1,
        isAttempted: {
          $cond: [{ $ifNull: ['$attemptData', false] }, true, false],
        },
        studentAnswer: {
          $ifNull: ['$attemptData.studentAnswer', null],
        },
        isCorrect: {
          $ifNull: ['$attemptData.isCorrect', null],
        },
        pointsEarned: {
          $ifNull: ['$attemptData.pointsEarned', 0],
        },
        timeSpent: {
          $ifNull: ['$attemptData.timeSpent', 0],
        },
        attemptMetadata: {
          $cond: [
            { $ifNull: ['$attemptData.attemptId', false] },
            {
              attemptId: '$attemptData.attemptId',
              attemptNumber: '$attemptData.attemptNumber',
              status: '$attemptData.status',
              timing: '$attemptData.timing',
              scoring: '$attemptData.scoring',
              submittedAt: '$attemptData.submittedAt',
            },
            null,
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        questions: {
          $push: {
            questionId: '$questionId',
            type: '$type',
            difficultyLevel: '$difficultyLevel',
            poolLevel: '$poolLevel',
            questionObject: '$questionObject',
            materials: '$materials',
            isAttempted: '$isAttempted',
            studentAnswer: '$studentAnswer',
            isCorrect: '$isCorrect',
            pointsEarned: '$pointsEarned',
            timeSpent: '$timeSpent',
          },
        },
        attemptMetadata: { $first: '$attemptMetadata' },
        quizDetails: { $first: '$quizDetails' },
      },
    },
    {
      $project: {
        _id: 0,
        questions: 1,
        attemptMetadata: {
          $mergeObjects: [
            '$attemptMetadata',
            {
              scoring: {
                $mergeObjects: [
                  '$attemptMetadata.scoring',
                  {
                    totalQuestions: { $size: '$questions' },
                    maxPoints: { $size: '$questions' },
                  },
                ],
              },
            },
          ],
        },
        quizDetails: {
          mode: '$quizDetails.mode',
          details: '$quizDetails.details',
          settings: {
            $mergeObjects: [
              '$quizDetails.settings',
              {
                questionCount: { $toString: { $size: '$questions' } },
              },
            ],
          },
          scheduleSettings: '$quizDetails.scheduleSettings',
          metaData: '$quizDetails.metaData',
          materials: '$quizDetails.materials',
        },
      },
    },
  ]);

  if (!result.length) {
    return { questions: [], attemptMetadata: null };
  }

  const payload = result[0];

  // For Practice Mode, ensure questions are ordered according to the
  // selected adaptive question ids (rather than aggregation order).
  if (
    mode === QUIZ_MODE.PRACTICE_MODE &&
    practiceQuestionIds &&
    practiceQuestionIds.length &&
    payload.questions &&
    payload.questions.length
  ) {
    const byId = new Map(
      payload.questions.map((q: any) => [q.questionId.toString(), q])
    );
    const orderedQuestions = practiceQuestionIds
      .map(id => byId.get(id.toString()))
      .filter(Boolean);

    // Fallback: if for some reason we couldn't map all ids, keep original.
    if (orderedQuestions.length === practiceQuestionIds.length) {
      payload.questions = orderedQuestions;
    }
  }

  if (mode === QUIZ_MODE.PRACTICE_MODE && practiceAdaptiveState) {
    const {
      setAssignments: _setAssignments,
      ...adaptiveStateWithoutAssignments
    } = practiceAdaptiveState;
    payload.attemptMetadata = {
      ...(payload.attemptMetadata || {}),
      adaptiveState: adaptiveStateWithoutAssignments,
      progression: {
        currentPoolLevel: practiceAdaptiveState.currentPoolLevel,
        lastSetScore: practiceAdaptiveState.lastSetScore,
        lastSetPassed: practiceAdaptiveState.lastSetPassed,
        masteryAchieved: practiceAdaptiveState.masteryAchieved,
        continuePractice: practiceAdaptiveState.masteryAchieved,
        setsServedInCurrentPool,
        maxSetsPerPool: practiceAdaptiveState.maxSetsPerPool,
        poolExhaustedAndReset,
      },
    };
  }

  return payload;
};

/**
 * Align summary timing with per-question times when available; fall back to stored
 * client total or wall clock from start/end.
 */
function resolveSummaryTiming(
  timing:
    | {
        startTime?: Date;
        endTime?: Date | null;
        totalTimeSpent?: number;
      }
    | null
    | undefined,
  responses: Array<{ questionTimeSpent?: number }> | null | undefined
):
  | {
      startTime?: Date;
      endTime?: Date | null;
      totalTimeSpent: number;
    }
  | null
  | undefined {
  if (!timing) {
    return timing;
  }
  const sumQuestion = totalTimeFromResponses(responses);
  if (sumQuestion > 0) {
    return { ...timing, totalTimeSpent: sumQuestion };
  }
  const stored =
    typeof timing.totalTimeSpent === 'number' ? timing.totalTimeSpent : 0;
  if (stored > 0) {
    return { ...timing, totalTimeSpent: stored };
  }
  const startMs = timing.startTime ? new Date(timing.startTime).getTime() : NaN;
  const endMs = timing.endTime ? new Date(timing.endTime).getTime() : NaN;
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return { ...timing, totalTimeSpent: Math.floor((endMs - startMs) / 1000) };
  }
  return { ...timing, totalTimeSpent: stored };
}

export const getPaginatedAttemptedQuestionsByQuizId = async (
  quizId: string,
  studentEtherId: string,
  page: number,
  limit: number
) => {
  const skip = (page - 1) * limit;
  const quizObjectId = new mongoose.Types.ObjectId(quizId);
  const normalizedEtherId = (studentEtherId || '').trim().toLowerCase();
  const attemptMatch = {
    $or: [{ quizId: quizObjectId }, { quizId }],
    $expr: {
      $eq: [
        {
          $toLower: {
            $trim: { input: { $ifNull: ['$studentInfo.etherId', ''] } },
          },
        },
        normalizedEtherId,
      ],
    },
  };

  const [attemptSummary, paginatedQuestions, quizDoc] = await Promise.all([
    StudentAttempt.findOne(attemptMatch)
      .select('scoring timing metadata responses')
      .lean(),
    StudentAttempt.aggregate([
      {
        $match: attemptMatch,
      },
      {
        $project: {
          responses: { $ifNull: ['$responses', []] },
        },
      },
      {
        $unwind: {
          path: '$responses',
          includeArrayIndex: 'responseIndex',
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $sort: { responseIndex: 1 },
      },
      {
        $facet: {
          paginatedData: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: 'questions',
                localField: 'responses.questionId',
                foreignField: '_id',
                as: 'questionDoc',
              },
            },
            {
              $unwind: {
                path: '$questionDoc',
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                _id: 0,
                responseIndex: 1,
                questionId: '$responses.questionId',
                studentAnswer: '$responses.studentAnswer',
                isCorrect: '$responses.isCorrect',
                pointsEarned: '$responses.point',
                questionTimeSpent: '$responses.questionTimeSpent',
                type: '$questionDoc.type',
                difficultyLevel: '$questionDoc.difficultyLevel',
                poolLevel: '$questionDoc.poolLevel',
                questionObject: '$questionDoc.questionObject',
                materials: '$questionDoc.materials',
              },
            },
          ],
          totalCount: [{ $count: 'count' }],
        },
      },
    ]),
    getQuizTitle(quizId),
  ]);

  const facet = paginatedQuestions[0] || { paginatedData: [], totalCount: [] };
  const totalCount = facet.totalCount?.[0]?.count || 0;
  const totalPages = totalCount > 0 ? Math.ceil(totalCount / limit) : 0;

  return {
    quizName: quizDoc,
    questions: facet.paginatedData || [],
    summary: {
      scoring: attemptSummary?.scoring || null,
      timing: resolveSummaryTiming(
        attemptSummary?.timing,
        attemptSummary?.responses as
          | Array<{ questionTimeSpent?: number }>
          | undefined
      ),
      submittedAt: attemptSummary?.metadata?.submittedAt || null,
    },
    pagination: {
      currentPage: page,
      totalPages,
      totalCount,
      limit,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

export const getStudentCompletedQuizzesByEtherId = async (etherId: string) =>
  await StudentAttempt.find({
    'studentInfo.etherId': etherId,
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  }).lean();

export const updateTiming = async (
  etherId: string,
  quizId: string,
  endTime: Date,
  totalTimeSpent: number
) => {
  if (await isPracticeModeQuiz(quizId)) {
    await persistPracticeModeTotalTime(quizId, etherId);
    return StudentAttempt.findOneAndUpdate(
      { quizId, 'studentInfo.etherId': etherId },
      { $set: { 'timing.endTime': endTime } },
      { new: true }
    );
  }

  return StudentAttempt.findOneAndUpdate(
    { quizId, 'studentInfo.etherId': etherId },
    { $set: { timing: { endTime, totalTimeSpent } } },
    { new: true }
  );
};

export const getStudentAttemptByQuizIdAndStudentInfo = async (
  quizId: string,
  studentEtherId: string
) =>
  await StudentAttempt.findOne({
    quizId,
    'studentInfo.etherId': studentEtherId,
  });

export const getStudentAttemptsByEtherId = async (etherId: string) =>
  await StudentAttempt.find({
    'studentInfo.etherId': etherId,
  }).lean();

export const getStudentQuizStatsByEtherId = async (etherId: string) => {
  const result = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: {
        'quiz.mode': { $in: ['Quick Quiz', 'Unit Test'] },
      },
    },
    {
      $group: {
        _id: null,
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
        totalSeconds: { $sum: '$timing.totalTimeSpent' },
      },
    },
    {
      $project: {
        _id: 0,
        totalPoints: 1,
        maxPoints: 1,
        totalSeconds: 1,
        averageScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            { $divide: ['$totalPoints', '$maxPoints'] },
            0,
          ],
        },
        totalHours: { $divide: ['$totalSeconds', 3600] },
      },
    },
  ]);

  return (
    result[0] || {
      totalPoints: 0,
      maxPoints: 0,
      totalSeconds: 0,
      averageScore: 0,
      totalHours: 0,
    }
  );
};

export const getStudentQuizStatsByQuizId = async (
  quizId: string,
  etherId: string
) => {
  const result = await StudentAttempt.aggregate([
    {
      $match: {
        quizId,
        'studentInfo.etherId': etherId,
      },
    },
    {
      $group: {
        _id: null,
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
        totalSeconds: { $sum: '$timing.totalTimeSpent' },
      },
    },
    {
      $project: {
        _id: 0,
        totalPoints: 1,
        maxPoints: 1,
        totalSeconds: 1,
        averageScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            { $divide: ['$totalPoints', '$maxPoints'] },
            0,
          ],
        },
        totalHours: { $divide: ['$totalSeconds', 3600] },
      },
    },
  ]);
  return (
    result[0] || {
      totalPoints: 0,
      maxPoints: 0,
      totalSeconds: 0,
      averageScore: 0,
      totalHours: 0,
    }
  );
};

export const getStudentSubjectStats = async (etherId: string) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const dayOfWeek = today.getDay();
  const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  const startOfThisWeek = new Date(today);
  startOfThisWeek.setDate(today.getDate() - daysFromMonday);
  startOfThisWeek.setHours(0, 0, 0, 0);

  const startOfLastWeek = new Date(startOfThisWeek);
  startOfLastWeek.setDate(startOfThisWeek.getDate() - 7);

  const endOfLastWeek = new Date(startOfThisWeek);
  endOfLastWeek.setDate(startOfThisWeek.getDate() - 1);
  endOfLastWeek.setHours(23, 59, 59, 999);

  const buildAggregationPipeline = (startDate: Date, endDate: Date) => [
    {
      $match: {
        'studentInfo.etherId': etherId,
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        $or: [
          { 'metadata.submittedAt': { $gte: startDate, $lte: endDate } },
          { createdAt: { $gte: startDate, $lte: endDate } },
        ],
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $group: {
        _id: '$quiz.metaData.subject',
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
      },
    },
    {
      $project: {
        _id: 0,
        subject: '$_id',
        averageScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
            0,
          ],
        },
      },
    },
  ];

  const [thisWeekResult, lastWeekResult] = await Promise.all([
    StudentAttempt.aggregate(buildAggregationPipeline(startOfThisWeek, now)),
    StudentAttempt.aggregate(
      buildAggregationPipeline(startOfLastWeek, endOfLastWeek)
    ),
  ]);

  const thisWeekMap = new Map(
    thisWeekResult.map(item => [item.subject, item.averageScore])
  );
  const lastWeekMap = new Map(
    lastWeekResult.map(item => [item.subject, item.averageScore])
  );

  const subjects = new Set<string>([
    ...thisWeekMap.keys(),
    ...lastWeekMap.keys(),
  ]);

  return Array.from(subjects).map(subject => ({
    subject,
    avgScore: `${Math.round(thisWeekMap.get(subject) ?? 0)}`,
    lastWeekAvgScore: `${Math.round(lastWeekMap.get(subject) ?? 0)}`,
  }));
};

export const getStudentSubjectStatsBySubject = async (
  subject: string,
  etherId: string
) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const dayOfWeek = today.getDay();
  const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  const startOfThisWeek = new Date(today);
  startOfThisWeek.setDate(today.getDate() - daysFromMonday);
  startOfThisWeek.setHours(0, 0, 0, 0);

  const startOfLastWeek = new Date(startOfThisWeek);
  startOfLastWeek.setDate(startOfThisWeek.getDate() - 7);

  const endOfLastWeek = new Date(startOfThisWeek);
  endOfLastWeek.setDate(startOfThisWeek.getDate() - 1);
  endOfLastWeek.setHours(23, 59, 59, 999);

  const thisWeekResult = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        $or: [
          { 'metadata.submittedAt': { $gte: startOfThisWeek, $lte: now } },
          { createdAt: { $gte: startOfThisWeek, $lte: now } },
        ],
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: {
        'quiz.metaData.subject': subject,
      },
    },
    {
      $group: {
        _id: null,
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
      },
    },
    {
      $project: {
        _id: 0,
        totalPoints: 1,
        maxPoints: 1,
        averageScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
            0,
          ],
        },
      },
    },
  ]);

  const lastWeekResult = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        $or: [
          {
            'metadata.submittedAt': {
              $gte: startOfLastWeek,
              $lte: endOfLastWeek,
            },
          },
          { createdAt: { $gte: startOfLastWeek, $lte: endOfLastWeek } },
        ],
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: {
        'quiz.metaData.subject': subject,
      },
    },
    {
      $group: {
        _id: null,
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
      },
    },
    {
      $project: {
        _id: 0,
        totalPoints: 1,
        maxPoints: 1,
        averageScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
            0,
          ],
        },
      },
    },
  ]);

  const thisWeekAvg = thisWeekResult[0]?.averageScore || 0;
  const lastWeekAvg = lastWeekResult[0]?.averageScore || 0;

  return {
    subject: subject,
    avgScore: `${Math.round(thisWeekAvg)}%`,
    lastWeekAvgScore: `${Math.round(lastWeekAvg)}%`,
  };
};

export const getTotalAttendedQuizzes = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  subject?: string
) => {
  // const query :Record<string, any> = {
  //   'studentInfo.etherId': etherId,
  //   'studentInfo.school': school,
  //   'studentInfo.curriculum': curriculum,
  //   'studentInfo.grade': grade,
  //   'studentInfo.division': division,
  //   status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  // };
  // if (subject) {
  //   query['quiz.metaData.subject'] = subject;
  // }
  // const totalAttendedQuizzes = await StudentAttempt.countDocuments(query);
  // return totalAttendedQuizzes;
  const pipeline: any[] = [
    {
      $match: {
        'studentInfo.etherId': etherId,
        'studentInfo.school': school,
        'studentInfo.curriculum': curriculum,
        'studentInfo.grade': grade,
        'studentInfo.division': division,
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    {
      $unwind: '$quiz',
    },
  ];

  // Add subject filter if provided
  if (subject) {
    pipeline.push({
      $match: {
        'quiz.metaData.subject': subject,
      },
    });
  }

  // Count the results
  pipeline.push({
    $count: 'total',
  });

  const result = await StudentAttempt.aggregate(pipeline);
  return result[0]?.total || 0;
};

export const getStudentTimingAndScores = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string
) =>
  await StudentAttempt.find({
    'studentInfo.etherId': etherId,
    'studentInfo.school': school,
    'studentInfo.curriculum': curriculum,
    'studentInfo.grade': grade,
    'studentInfo.division': { $in: division },
  })
    .select('quizId timing scoring metadata createdAt responses studentInfo')
    .lean();

export const getStudentWeekAtGlance = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  divisionArray: any
) => {
  const weekAtGlanceData = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
        'studentInfo.school': school,
        'studentInfo.curriculum': curriculum,
        'studentInfo.grade': grade,
        'studentInfo.division': { $in: divisionArray },
      },
    },
    {
      $group: {
        _id: null,
        totalTimeSpent: { $sum: '$timing.totalTimeSpent' },
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
      },
    },
    {
      $project: {
        _id: 0,
        timeSpent: '$totalTimeSpent',
        overallAverage: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            {
              $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100],
            },
            0,
          ],
        },
      },
    },
  ]);
  return (
    weekAtGlanceData[0] || {
      timeSpent: 0,
      overallAverage: 0,
    }
  );
};

export const getStudentPerformanceSnapShot = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string
) => {
  const today = moment().startOf('day').toDate();

  const dayOfWeek = moment().day();
  const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  const startOfCurrentWeek = moment(today)
    .subtract(daysFromMonday, 'days')
    .startOf('day')
    .toDate();
  const endOfCurrentWeek = moment(startOfCurrentWeek)
    .add(6, 'days')
    .endOf('day')
    .toDate();

  const startOfLastWeek = moment(startOfCurrentWeek)
    .subtract(7, 'days')
    .startOf('day')
    .toDate();
  const endOfLastWeek = moment(startOfCurrentWeek)
    .subtract(1, 'days')
    .endOf('day')
    .toDate();

  const result = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.etherId': etherId,
        'studentInfo.school': school,
        'studentInfo.curriculum': curriculum,
        'studentInfo.grade': grade,
        'studentInfo.division': { $in: division },
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        $or: [
          {
            'metadata.submittedAt': {
              $gte: startOfLastWeek,
              $lte: endOfCurrentWeek,
            },
          },
          {
            $and: [
              { 'metadata.submittedAt': null },
              { createdAt: { $gte: startOfLastWeek, $lte: endOfCurrentWeek } },
            ],
          },
        ],
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    {
      $unwind: {
        path: '$quiz',
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $addFields: {
        submittedDate: {
          $ifNull: ['$metadata.submittedAt', '$createdAt'],
        },
        scorePercentage: {
          $cond: [
            { $gt: ['$scoring.maxPoints', 0] },
            {
              $multiply: [
                { $divide: ['$scoring.totalPoints', '$scoring.maxPoints'] },
                100,
              ],
            },
            0,
          ],
        },
      },
    },
    {
      $addFields: {
        isCurrentWeek: {
          $and: [
            { $gte: ['$submittedDate', startOfCurrentWeek] },
            { $lte: ['$submittedDate', endOfCurrentWeek] },
          ],
        },
        isLastWeek: {
          $and: [
            { $gte: ['$submittedDate', startOfLastWeek] },
            { $lte: ['$submittedDate', endOfLastWeek] },
          ],
        },
      },
    },
    {
      $group: {
        _id: '$quiz.metaData.subject',
        currentWeekTotalPoints: {
          $sum: {
            $cond: ['$isCurrentWeek', '$scoring.totalPoints', 0],
          },
        },
        currentWeekMaxPoints: {
          $sum: {
            $cond: ['$isCurrentWeek', '$scoring.maxPoints', 0],
          },
        },
        lastWeekTotalPoints: {
          $sum: {
            $cond: ['$isLastWeek', '$scoring.totalPoints', 0],
          },
        },
        lastWeekMaxPoints: {
          $sum: {
            $cond: ['$isLastWeek', '$scoring.maxPoints', 0],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        subject: '$_id',
        currentWeek: {
          $cond: [
            { $gt: ['$currentWeekMaxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [
                    {
                      $divide: [
                        '$currentWeekTotalPoints',
                        '$currentWeekMaxPoints',
                      ],
                    },
                    100,
                  ],
                },
                2,
              ],
            },
            0,
          ],
        },
        lastWeek: {
          $cond: [
            { $gt: ['$lastWeekMaxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [
                    { $divide: ['$lastWeekTotalPoints', '$lastWeekMaxPoints'] },
                    100,
                  ],
                },
                2,
              ],
            },
            0,
          ],
        },
      },
    },
    {
      $sort: { subject: 1 },
    },
  ]);

  return result;
};

export const getStudentAttemptByStudentMetaData = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string | string[]
) => {
  const divisions = Array.isArray(division) ? division : [division];
  const studentAttempt = await StudentAttempt.findOne({
    'studentInfo.etherId': etherId,
    'studentInfo.school': school,
    'studentInfo.curriculum': curriculum,
    'studentInfo.grade': grade,
    'studentInfo.division': { $in: divisions },
  }).select(
    'studentInfo.name studentInfo.email studentInfo.school studentInfo.curriculum studentInfo.grade studentInfo.division'
  );
  return studentAttempt;
};

export const getUniqueStudentsByStudentMetaData = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string | string[]
) => {
  const uniqueStudents = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.school': school,
        'studentInfo.curriculum': curriculum,
        'studentInfo.grade': grade,
        'studentInfo.division': { $in: division },
      },
    },
    {
      $group: {
        _id: '$studentInfo.etherId',
        studentInfo: { $first: '$studentInfo' },
      },
    },
    {
      $project: {
        _id: 0,
        etherId: '$_id',
        studentInfo: 1,
      },
    },
  ]);
  return uniqueStudents;
};

/**
 * Distinct (school, curriculum, grade, division) that had at least one completed attempt
 * in the given week. Used by weekly report job to find classes to generate reports for.
 */
export const getDistinctClassesWithAttemptsInWeek = async (
  weekStart: Date,
  weekEnd: Date,
  school?: string
): Promise<
  { school: string; curriculum: string; grade: string; division: string[] }[]
> => {
  const dateMatch = {
    $or: [
      {
        'metadata.submittedAt': {
          $gte: weekStart,
          $lte: weekEnd,
        },
      },
      {
        $and: [
          {
            $or: [
              { 'metadata.submittedAt': null },
              { 'metadata.submittedAt': { $exists: false } },
            ],
          },
          { createdAt: { $gte: weekStart, $lte: weekEnd } },
        ],
      },
    ],
  };
  const baseMatch: Record<string, unknown> = {
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
    ...dateMatch,
  };
  if (school) {
    baseMatch['studentInfo.school'] = school;
  }
  const result = await StudentAttempt.aggregate([
    { $match: baseMatch },
    {
      $group: {
        _id: {
          school: '$studentInfo.school',
          curriculum: '$studentInfo.curriculum',
          grade: '$studentInfo.grade',
          division: '$studentInfo.division',
        },
      },
    },
    {
      $project: {
        _id: 0,
        school: '$_id.school',
        curriculum: '$_id.curriculum',
        grade: '$_id.grade',
        division: {
          $cond: [
            { $isArray: '$_id.division' },
            '$_id.division',
            ['$_id.division'],
          ],
        },
      },
    },
  ]);
  return result;
};

/**
 * Unique students (etherId + studentInfo) who had at least one completed attempt
 * in the given week for the given class.
 */
export const getUniqueStudentsWhoAttemptedInWeek = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string | string[],
  weekStart: Date,
  weekEnd: Date
): Promise<{ etherId: string; studentInfo: Record<string, unknown> }[]> => {
  const divisionArr = Array.isArray(division) ? division : [division];
  const dateMatch = {
    $or: [
      { 'metadata.submittedAt': { $gte: weekStart, $lte: weekEnd } },
      {
        $and: [
          {
            $or: [
              { 'metadata.submittedAt': null },
              { 'metadata.submittedAt': { $exists: false } },
            ],
          },
          { createdAt: { $gte: weekStart, $lte: weekEnd } },
        ],
      },
    ],
  };
  const uniqueStudents = await StudentAttempt.aggregate([
    {
      $match: {
        'studentInfo.school': school,
        'studentInfo.curriculum': curriculum,
        'studentInfo.grade': grade,
        'studentInfo.division': { $in: divisionArr },
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        ...dateMatch,
      },
    },
    {
      $group: {
        _id: '$studentInfo.etherId',
        studentInfo: { $first: '$studentInfo' },
      },
    },
    {
      $project: {
        _id: 0,
        etherId: '$_id',
        studentInfo: 1,
      },
    },
  ]);
  return uniqueStudents;
};

export const getAllStudents = async ({
  school,
  grade,
  division,
  role = 'currentStudent',
}: {
  school: string;
  grade: string;
  division: string;
  role?: string;
}) => {
  const response = await axios.get(`${process.env.ETHER_USER_API}/public`, {
    params: { school, grade, division, role },
    headers: {
      Authorization: `Bearer ${process.env.ETHER_USER_AUTHORIZATION_TOKEN}`,
      Client: process.env.CLIENT_ID ?? 'ELEVATE',
      'Content-Type': 'application/json',
    },
  });
  return response.data;
};
export const getTotalEnrolledStudents = async (
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  startDate?: string,
  endDate?: string,
  subject?: string
) => {
  const filter: Record<string, any> = {
    'studentInfo.school': school,
    'studentInfo.curriculum': curriculum,
    'studentInfo.grade': grade,
    'studentInfo.division': division,
    'quiz.scheduleSettings.isPublished': true,
    'quiz.mode': { $ne: QUIZ_MODE.PRACTICE_MODE },
    'quiz.status': QUIZ_STATUS.APPROVED as string,
    // 'quiz.scheduleSettings.startDate': {
    //   $gte: moment(startDate).toDate(),
    //   $lte: moment(endDate).toDate(),
    // },
  };

  if (startDate) {
    filter['quiz.scheduleSettings.startDate'] = {
      $gte: moment(startDate).toDate(),
    };
  }

  if (endDate) {
    filter['quiz.scheduleSettings.endDate'] = {
      $lte: moment(endDate).toDate(),
    };
  }

  if (subject) {
    filter['quiz.metaData.subject'] = subject;
  }

  const totalEnrolledStudents = await StudentAttempt.aggregate([
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: filter,
    },
    {
      $group: {
        _id: null,
        uniqueStudents: { $addToSet: '$studentInfo.etherId' },
      },
    },
    {
      $project: {
        enrolledStudents: { $size: '$uniqueStudents' },
      },
    },
  ]);

  return totalEnrolledStudents[0]?.enrolledStudents || 0;
};

export const getTotalTimeSpentByQuiz = async ({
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
    'studentInfo.school': school,
    'studentInfo.curriculum': curriculum,
    'studentInfo.grade': grade,
    'studentInfo.division': division,
    'quiz.mode': { $ne: QUIZ_MODE.PRACTICE_MODE },
    'quiz.status': QUIZ_STATUS.APPROVED as string,
  };

  if (startDate) {
    filter['quiz.scheduleSettings.startDate'] = {
      $gte: moment(startDate).toDate(),
    };
  }

  if (endDate) {
    filter['quiz.scheduleSettings.endDate'] = {
      $lte: moment(endDate).toDate(),
    };
  }

  if (subject) {
    filter['quiz.metaData.subject'] = subject;
  }
  const totalTimeSpent = await StudentAttempt.aggregate([
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $match: filter,
    },
    {
      $group: {
        _id: null,
        totalTimeSpent: { $sum: '$timing.totalTimeSpent' },
      },
    },
    {
      $project: {
        _id: 0,
        totalTimeSpent: 1,
      },
    },
  ]);
  return totalTimeSpent[0]?.totalTimeSpent || 0;
};

export const getTotalQuizAverageTimeTaken = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string
) => {
  const matchFilter: Record<string, unknown> = {
    'studentInfo.etherId': etherId,
    'studentInfo.school': school,
    'studentInfo.curriculum': curriculum,
    'studentInfo.grade': grade,
    'studentInfo.division': division,
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
    'timing.totalTimeSpent': { $gt: 0 },
  };

  const result = await StudentAttempt.aggregate([
    {
      $match: matchFilter,
    },
    {
      $group: {
        _id: null,
        averageTimeTaken: {
          $avg: '$timing.totalTimeSpent',
        },
        totalQuizzesAttempted: {
          $sum: 1,
        },
      },
    },
    {
      $project: {
        _id: 0,
        averageTimeTaken: 1,
        totalQuizzesAttempted: 1,
      },
    },
  ]);

  return (
    result[0] ?? {
      averageTimeTaken: 0,
      totalQuizzesAttempted: 0,
    }
  );
};
