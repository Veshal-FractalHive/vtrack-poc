import StudentStreak from '../../../models/db/student-streak-model.js';
import * as studentAttemptService from '../student-attempts/student-attempts.js';
import * as quizService from '../quiz/quiz-service.js';
import { STUDENT_ATTEMPT_STATUS } from '../../../utils/constants/question.js';
import { QUIZ_STREAK_ACCURACY_THRESHOLD } from '../../../utils/constants/quiz.js';

type AcademicYear = { from: string; to: string };

export const getStudentStreakByEtherId = async (etherId: string) =>
  await StudentStreak.findOne({
    'studentInfo.etherId': etherId,
  });

export const getStudentStreakByStudentMetaData = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string
) => {
  const result = await StudentStreak.findOne({
    'studentInfo.etherId': etherId,
    'studentInfo.school': school,
    'studentInfo.curriculum': curriculum,
    'studentInfo.grade': grade,
    'studentInfo.division': { $in: division },
  });
  return (
    result?.streakData?.quizData || {
      currentStreakCount: 0,
      longestStreakCount: 0,
    }
  );
};

export const createStudentStreak = async (
  studentInfo: {
    etherId: string;
    school: string;
    curriculum: string;
    grade: string;
    division: string;
  },
  streakData: {
    quizData: {
      currentStreakCount: number;
      currentStreakStartDate: Date;
      longestStreakCount: number;
      longestStreakStartDate: Date;
    };
    accuracyData: {
      currentStreakCount: number;
      currentStreakStartDate: Date;
      longestStreakCount: number;
      longestStreakStartDate: Date;
    };
  }
) =>
  await StudentStreak.create({
    studentInfo,
    streakData,
  });

export const upsertStudentStreak = async (
  studentInfo: {
    etherId: string;
    name: string;
    email: string;
    school: string;
    curriculum: string;
    grade: string;
    division: string;
  },
  streakData: {
    quizData: {
      currentStreakCount: number;
      currentStreakStartDate: Date | null;
      longestStreakCount: number;
      longestStreakStartDate: Date | null;
    };
    accuracyData: {
      currentStreakCount: number;
      currentStreakStartDate: Date | null;
      longestStreakCount: number;
      longestStreakStartDate: Date | null;
    };
  }
) => {
  const existingStudentStreak = await StudentStreak.findOne({
    'studentInfo.etherId': studentInfo.etherId,
  });
  if (existingStudentStreak) {
    return await StudentStreak.findOneAndUpdate(
      { 'studentInfo.etherId': studentInfo.etherId },
      { $set: { streakData } },
      { new: true }
    );
  } else {
    return await StudentStreak.create({
      studentInfo,
      streakData,
    });
  }
};

export const updateStudentStreak = async (
  etherId: string,
  streakData: {
    quizData: {
      currentStreakCount: number;
      currentStreakStartDate: Date;
      longestStreakCount: number;
      longestStreakStartDate: Date;
    };
  }
) =>
  await StudentStreak.findOneAndUpdate(
    { 'studentInfo.etherId': etherId },
    { $set: { streakData } },
    { new: true }
  );

export const calculateQuizStreak = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  academicYear: { from: string; to: string },
  currentQuizId: string
) => {
  const allPublishedQuizzes = await quizService.getPublishedQuizzesForStreak(
    school,
    curriculum,
    grade,
    division,
    academicYear
  );

  if (allPublishedQuizzes.length === 0) {
    return {
      currentStreakCount: 1,
      currentStreakStartDate: new Date(),
      longestStreakCount: 1,
      longestStreakStartDate: new Date(),
      streakBroken: false,
    };
  }

  const completedAttempts =
    await studentAttemptService.getStudentCompletedQuizzesByEtherId(etherId);

  const completedQuizIds = new Set(
    completedAttempts.map(attempt => attempt.quizId.toString())
  );

  const currentQuizIndex = allPublishedQuizzes.findIndex(
    quiz => quiz._id.toString() === currentQuizId
  );

  if (currentQuizIndex === -1) {
    return {
      currentStreakCount: 1,
      currentStreakStartDate: new Date(),
      longestStreakCount: 1,
      longestStreakStartDate: new Date(),
      streakBroken: false,
    };
  }

  let currentStreakCount = 0;
  let streakStartIndex = currentQuizIndex;

  for (let i = currentQuizIndex; i >= 0; i--) {
    const quizId = allPublishedQuizzes[i]._id.toString();

    if (completedQuizIds.has(quizId) || quizId === currentQuizId) {
      currentStreakCount++;
      streakStartIndex = i;
    } else {
      break;
    }
  }

  const existingStreak = await StudentStreak.findOne({
    'studentInfo.etherId': etherId,
  });

  const previousLongestStreak =
    existingStreak?.streakData?.quizData?.longestStreakCount || 0;
  const longestStreakCount = Math.max(
    currentStreakCount,
    previousLongestStreak
  );

  const isNewRecord = currentStreakCount > previousLongestStreak;
  const streakStartDate =
    allPublishedQuizzes[streakStartIndex]?.createdAt || new Date();

  return {
    currentStreakCount,
    currentStreakStartDate: streakStartDate,
    longestStreakCount,
    longestStreakStartDate: isNewRecord
      ? streakStartDate
      : existingStreak?.streakData?.quizData?.longestStreakStartDate ||
        new Date(),
    streakBroken: currentStreakCount === 1 && completedAttempts.length > 1,
    isNewRecord,
  };
};

export const calculateQuizStreakTimeBased = async (
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string,
  academicYear: AcademicYear,
  currentQuizId: string,
  accuracyThreshold: number
) => {
  // 1) Get all completed attempts for the student (status COMPLETED), newest first.
  const completedAttempts = await studentAttemptService
    .getStudentCompletedQuizzesByEtherId(etherId)
    .then(attempts =>
      attempts
        .filter(a => a.status === STUDENT_ATTEMPT_STATUS.COMPLETED)
        .sort((a, b) => {
          const ta = new Date(
            a.timing?.endTime || a.updatedAt || a.createdAt
          ).getTime();
          const tb = new Date(
            b.timing?.endTime || b.updatedAt || b.createdAt
          ).getTime();
          return tb - ta; // desc
        })
    );

  if (completedAttempts.length === 0) {
    const now = new Date();
    return {
      currentStreakCount: 1,
      currentStreakStartDate: now,
      longestStreakCount: 1,
      longestStreakStartDate: now,
      streakBroken: false,
      isNewRecord: true,
      accuracyCurrentStreakCount: 0,
      accuracyCurrentStreakStartDate: null,
      accuracyLongestStreakCount: 0,
      accuracyLongestStreakStartDate: null,
      accuracyIsNewRecord: false,
    };
  }

  // 2) Build a map of quiz schedule windows (only published, correct school/curriculum/etc).
  const quizzes = await quizService.getPublishedQuizzesForStreak(
    school,
    curriculum,
    grade,
    division,
    academicYear
  );
  const quizMeta = new Map(
    quizzes.map(q => [
      q._id.toString(),
      {
        start: q.scheduleSettings?.startDate
          ? new Date(q.scheduleSettings.startDate)
          : null,
        end: q.scheduleSettings?.endDate
          ? new Date(q.scheduleSettings.endDate)
          : null,
      },
    ])
  );

  // 3) Define helper: is this completion valid (within its quiz window)?
  const isWithinWindow = (attempt: any) => {
    const quizId = attempt.quizId.toString();
    const meta = quizMeta.get(quizId);
    if (!meta) return false; // not a published quiz in scope
    const doneAt = new Date(
      attempt.timing?.endTime || attempt.updatedAt || attempt.createdAt
    );
    if (meta.start && doneAt < meta.start) return false;
    if (meta.end && doneAt > meta.end) return false;
    return true;
  };

  // 4) Define “consecutive” rule: same calendar day OR within 24h rolling gap.
  const isConsecutive = (prevDate: Date, nextDate: Date) => {
    const sameDay =
      prevDate.getFullYear() === nextDate.getFullYear() &&
      prevDate.getMonth() === nextDate.getMonth() &&
      prevDate.getDate() === nextDate.getDate();
    const within24h =
      Math.abs(prevDate.getTime() - nextDate.getTime()) <= 24 * 60 * 60 * 1000;
    return sameDay || within24h;
  };

  const scorePct = (attempt: any) => {
    const max = attempt?.scoring?.maxPoints || 0;
    const total = attempt?.scoring?.totalPoints || 0;
    return max > 0 ? (total / max) * 100 : 0;
  };

  // 5) Walk the attempts in time order to count the streak.
  let currentStreakCount = 0;
  let currentStreakStartDate = new Date();
  for (let i = 0; i < completedAttempts.length; i++) {
    const attempt = completedAttempts[i];
    if (!isWithinWindow(attempt)) break;

    const completedAt = new Date(
      attempt.timing?.endTime || attempt.updatedAt || attempt.createdAt
    );

    if (currentStreakCount === 0) {
      currentStreakCount = 1;
      currentStreakStartDate = completedAt;
      continue;
    }

    const prevAttempt = completedAttempts[i - 1];
    const prevCompletedAt = new Date(
      prevAttempt.timing?.endTime ||
        prevAttempt.updatedAt ||
        prevAttempt.createdAt
    );

    if (isConsecutive(prevCompletedAt, completedAt)) {
      currentStreakCount += 1;
      currentStreakStartDate = completedAt;
    } else {
      break;
    }
  }

  // 4) Accuracy streak (score >= threshold)
  let accCurrent = 0;
  let accStart: Date | null = null;

  for (let i = 0; i < completedAttempts.length; i++) {
    const attempt = completedAttempts[i];
    if (!isWithinWindow(attempt)) break;

    const pct = scorePct(attempt);
    if (pct < QUIZ_STREAK_ACCURACY_THRESHOLD) break;

    const completedAt = new Date(
      attempt.timing?.endTime || attempt.updatedAt || attempt.createdAt
    );

    if (accCurrent === 0) {
      accCurrent = 1;
      accStart = completedAt;
      continue;
    }

    const prevAttempt = completedAttempts[i - 1];
    const prevPct = scorePct(prevAttempt);

    // Consecutive by completion order only (no same-day/24h rule for accuracy streak)
    if (
      prevPct >= QUIZ_STREAK_ACCURACY_THRESHOLD &&
      isWithinWindow(prevAttempt)
    ) {
      accCurrent += 1;
      accStart = completedAt;
    } else {
      break;
    }
  }

  // 6) Compare to stored longest streak.
  const existing = await StudentStreak.findOne({
    'studentInfo.etherId': etherId,
  });

  const previousLongest =
    existing?.streakData?.quizData?.longestStreakCount || 0;
  const longestStreakCount = Math.max(currentStreakCount, previousLongest);
  const isNewRecord = currentStreakCount > previousLongest;

  const previousAccLongest =
    existing?.streakData?.accuracyData?.longestStreakCount || 0;
  const accuracyLongestStreakCount = Math.max(accCurrent, previousAccLongest);
  const accuracyIsNewRecord = accCurrent > previousAccLongest;

  return {
    // quiz streak
    currentStreakCount,
    currentStreakStartDate,
    longestStreakCount,
    longestStreakStartDate: isNewRecord
      ? currentStreakStartDate
      : existing?.streakData?.quizData?.longestStreakStartDate ||
        currentStreakStartDate,
    streakBroken: currentStreakCount === 1 && completedAttempts.length > 1,
    isNewRecord,

    // accuracy streak
    accuracyCurrentStreakCount: accCurrent,
    accuracyCurrentStreakStartDate: accStart,
    accuracyLongestStreakCount,
    accuracyLongestStreakStartDate: accuracyIsNewRecord
      ? accStart
      : existing?.streakData?.accuracyData?.longestStreakStartDate || accStart,
    accuracyIsNewRecord,
  };
};
