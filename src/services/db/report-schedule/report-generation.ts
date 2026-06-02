import moment from 'moment';
import * as reportGenerationHelpers from '../../../utils/helpers/report-generation-helpers.js';
import * as studentAttemptsService from '../student-attempts/student-attempts.js';
import { getRemarks } from '../message-templates/message-template-service.js';
import { getQuizDetails, getQuizzesByIds } from '../quiz/quiz-service.js';
import { getStudentStreakByStudentMetaData } from '../streak/streak-service.js';
import { HIGH_PERFORMER_STREAK_COUNT } from '../../../utils/constants/report-generation.js';
import Quiz from '../../../models/db/quiz-model.js';

export const weekRange = reportGenerationHelpers.getCurrentWeekRange();
/**
 * Generate report for a single student
 */
export async function generateStudentReport(
  etherId: string,
  school: string,
  curriculum: string,
  grade: string,
  division: string | string[]
) {
  const divisionArray = Array.isArray(division) ? division : [division];

  // 1. Centralized Week Date Logic (Monday to Sunday)
  const today = moment().startOf('day');
  const dayOfWeek = today.day();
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

  const weekRangeStr = `${moment(startOfCurrentWeek).format('MMM DD, YYYY')} - ${moment(endOfCurrentWeek).format('MMM DD, YYYY')}`;

  // 2. Fetch All Student Attempts
  const studentAttempts =
    await studentAttemptsService.getStudentTimingAndScores(
      etherId,
      school,
      curriculum,
      grade,
      divisionArray as any
    );

  if (!studentAttempts || studentAttempts.length === 0) return null;

  // Filter attempts for this week and last week
  const isThisWeek = (attempt: any) => {
    const date = attempt.metadata?.submittedAt || attempt.createdAt;
    return date >= startOfCurrentWeek && date <= endOfCurrentWeek;
  };
  const isLastWeek = (attempt: any) => {
    const date = attempt.metadata?.submittedAt || attempt.createdAt;
    return date >= startOfLastWeek && date <= endOfLastWeek;
  };

  const currentWeekAttempts = studentAttempts.filter(isThisWeek);
  const lastWeekAttempts = studentAttempts.filter(isLastWeek);

  // 3. Fetch All Relevant Quizzes
  const scheduledQuizzes = await getQuizDetails(
    etherId,
    school,
    curriculum,
    grade,
    divisionArray as any,
    { from: startOfCurrentWeek, to: endOfCurrentWeek }
  );

  const currentWeekQuizIds = new Set(
    currentWeekAttempts.map(a => a.quizId.toString())
  );
  const scheduledQuizIds = new Set(scheduledQuizzes.map(q => q._id.toString()));
  const activeOnlyQuizIds = [...currentWeekQuizIds].filter(
    id => !scheduledQuizIds.has(id)
  );

  const activeOnlyQuizzes =
    activeOnlyQuizIds.length > 0
      ? await getQuizzesByIds(activeOnlyQuizIds)
      : [];

  const allRelevantQuizzes = [...scheduledQuizzes, ...activeOnlyQuizzes];
  const quizModeMap = new Map<string, string>();
  allRelevantQuizzes.forEach((q: any) =>
    quizModeMap.set(q._id.toString(), q.mode)
  );
  const quizTitles = allRelevantQuizzes
    .map((q: any) => q.details?.title)
    .filter(Boolean)
    .join(', ');

  // 4. Calculate Week at a Glance (Manually with Normalization)
  let totalPoints = 0;
  let totalMaxPoints = 0;
  let platformTimeSeconds = 0;

  currentWeekAttempts.forEach(attempt => {
    const quizId = attempt.quizId.toString();
    const mode = quizModeMap.get(quizId);

    let attemptPoints = attempt.scoring?.totalPoints || 0;
    let attemptMaxPoints = attempt.scoring?.maxPoints || 0;

    if (mode === 'Practice Mode') {
      attemptMaxPoints = 10;
      if (attemptPoints > 10) attemptPoints = 10;
    }

    totalPoints += attemptPoints;
    totalMaxPoints += attemptMaxPoints;

    // Time Logic: totalTimeSpent fallback to sum of responses
    let time = attempt.timing?.totalTimeSpent || 0;
    if (time === 0 && attempt.responses && attempt.responses.length > 0) {
      time = attempt.responses.reduce(
        (sum: number, r: any) => sum + (r.questionTimeSpent || 0),
        0
      );
    }
    platformTimeSeconds += time;
  });

  const overallAverage =
    totalMaxPoints > 0 ? (totalPoints / totalMaxPoints) * 100 : 0;

  // Get quiz streak
  const quizStreak = await getStudentStreakByStudentMetaData(
    etherId,
    school,
    curriculum,
    grade,
    divisionArray as any
  );

  const weekAtGlanceStatus =
    reportGenerationHelpers.getStudentPerformanceStatus(
      quizStreak.currentStreakCount || 0,
      overallAverage
    );

  const statusKey = Object.keys(weekAtGlanceStatus)[0] || 'on-track';
  let categoryKey: string = statusKey;
  if (statusKey === 'high-performer') {
    categoryKey = 'high-performers';
  } else if (statusKey === 'on-track') {
    categoryKey = 'medium-performers';
  } else if (statusKey === 'needs-support') {
    categoryKey = 'needs-support';
  }

  const rawRemarks = await getRemarks(categoryKey);

  const firstAttempt = studentAttempts[0];

  const studentInfo = {
    etherId,
    name: firstAttempt?.studentInfo?.name || 'Student',
    email: firstAttempt?.studentInfo?.email || '',
    school: firstAttempt?.studentInfo?.school || school,
    curriculum: firstAttempt?.studentInfo?.curriculum || curriculum,
    grade: firstAttempt?.studentInfo?.grade || grade,
    division:
      firstAttempt?.studentInfo?.division ||
      (Array.isArray(divisionArray) ? divisionArray[0] : divisionArray) ||
      '',
    week: weekRangeStr,
  };

  const remarks = rawRemarks.map(remark =>
    remark
      .replace('{studentName}', studentInfo.name)
      .replace('{quizTitle}', quizTitles)
  );

  const weekAtGlance = {
    timeSpent: platformTimeSeconds,
    overallAverage,
    quizStreak: {
      currentStreakCount: quizStreak.currentStreakCount || 0,
      longestStreakCount: quizStreak.longestStreakCount || 0,
    },
    status: weekAtGlanceStatus,
    remarks,
  };

  // 5. Performance Snapshot (Subjects)
  const allQuizIds = [
    ...new Set(studentAttempts.map(a => a.quizId.toString())),
  ];
  const allQuizzes = await Quiz.find({ _id: { $in: allQuizIds } })
    .select('metaData.subject mode details')
    .lean();
  const quizInfoMap = new Map<string, any>();
  allQuizzes.forEach((q: any) =>
    quizInfoMap.set(q._id.toString(), {
      subject: q.metaData?.subject,
      mode: q.mode,
      title: q.details?.title,
    })
  );

  const subjects = [
    ...new Set(allQuizzes.map((q: any) => q.metaData?.subject)),
  ].filter(Boolean);

  const finalPerformanceSnapshot = subjects.map(subjectName => {
    let currSubPoints = 0;
    let currSubMax = 0;
    let lastSubPoints = 0;
    let lastSubMax = 0;

    studentAttempts.forEach(attempt => {
      const qInfo = quizInfoMap.get(attempt.quizId.toString());
      if (!qInfo || qInfo.subject !== subjectName) return;

      let pts = attempt.scoring?.totalPoints || 0;
      let max = attempt.scoring?.maxPoints || 0;
      if (qInfo.mode === 'Practice Mode') {
        max = 10;
        if (pts > 10) pts = 10;
      }

      if (isThisWeek(attempt)) {
        currSubPoints += pts;
        currSubMax += max;
      } else if (isLastWeek(attempt)) {
        lastSubPoints += pts;
        lastSubMax += max;
      }
    });

    const currentWeekScore =
      currSubMax > 0 ? (currSubPoints / currSubMax) * 100 : 0;
    const lastWeekScore =
      lastSubMax > 0 ? (lastSubPoints / lastSubMax) * 100 : 0;

    const change = reportGenerationHelpers.calculatePerformanceChange(
      currentWeekScore,
      lastWeekScore
    );

    return {
      subject: subjectName,
      lastWeek: lastWeekScore,
      currentWeek: currentWeekScore,
      change: {
        status: change.status,
        score: change.score,
        percentage: change.percentage,
      },
      status: change.status,
    };
  });

  // 6. Detailed Activity – build from attempted quizzes so every subject appears
  const detailedActivityByMode: any = {};
  const attemptedQuizIds = [
    ...new Set(currentWeekAttempts.map(a => a.quizId.toString())),
  ];
  attemptedQuizIds.forEach(quizId => {
    const qInfo = quizInfoMap.get(quizId);
    if (!qInfo) return;
    const mode = qInfo.mode;
    const quizName = qInfo.title || 'Unknown Quiz';
    const attempts = currentWeekAttempts.filter(
      a => a.quizId.toString() === quizId
    );

    if (!detailedActivityByMode[mode]) detailedActivityByMode[mode] = {};

    let totalScore = 0;
    let totalMaxScore = 0;
    let totalTime = 0;

    attempts.forEach(attempt => {
      let pts = attempt.scoring?.totalPoints || 0;
      let max = attempt.scoring?.maxPoints || 0;
      if (mode === 'Practice Mode') {
        max = 10;
        if (pts > 10) pts = 10;
      }
      totalScore += pts;
      totalMaxScore += max;

      let time = attempt.timing?.totalTimeSpent || 0;
      if (time === 0 && attempt.responses && attempt.responses.length > 0) {
        time = attempt.responses.reduce(
          (sum: number, r: any) => sum + (r.questionTimeSpent || 0),
          0
        );
      }
      totalTime += time;
    });

    detailedActivityByMode[mode][quizName] = {
      score: totalScore,
      totalScore: totalMaxScore,
      time: totalTime,
      subject: qInfo.subject || 'General',
    };
  });

  return {
    studentInfo,
    weekAtGlance,
    performanceSnapshot: finalPerformanceSnapshot,
    detailedActivity: {
      score: overallAverage,
      modes: detailedActivityByMode,
    },
  };
}

export async function generateCompleteReport(
  school: string,
  curriculum: string,
  grade: string,
  division: string | string[]
) {
  const divisionArray = Array.isArray(division) ? division : [division];

  const uniqueStudents =
    await studentAttemptsService.getUniqueStudentsByStudentMetaData(
      school,
      curriculum,
      grade,
      divisionArray
    );

  if (!uniqueStudents || uniqueStudents.length === 0) {
    return [];
  }

  const studentReports = await Promise.all(
    uniqueStudents.map(async student => {
      const etherId = student.etherId;
      return await generateStudentReport(
        etherId,
        school,
        curriculum,
        grade,
        divisionArray
      );
    })
  );

  return studentReports.filter(report => report !== null);
}

/**
 * Generate reports only for the given students in a class (used when driving from
 * "students who attempted in the week" instead of all students in class).
 */
export async function generateReportsForStudentsInClass(
  school: string,
  curriculum: string,
  grade: string,
  division: string | string[],
  students: { etherId: string; studentInfo?: Record<string, unknown> }[]
) {
  const divisionArray = Array.isArray(division) ? division : [division];
  if (!students || students.length === 0) {
    return [];
  }
  const studentReports = await Promise.all(
    students.map(async student =>
      generateStudentReport(
        student.etherId,
        school,
        curriculum,
        grade,
        divisionArray
      )
    )
  );
  return studentReports.filter(
    (report): report is NonNullable<typeof report> => report !== null
  );
}
