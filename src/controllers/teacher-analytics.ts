import { Request, Response } from 'express';
import * as quizService from '../services/db/quiz/quiz-service.js';
import * as studentAttemptService from '../services/db/student-attempts/student-attempts.js';
import { PaginationInfo } from '../types/express.js';
import { fetchUserDetailsByEtherId } from '../services/external/user/user-service.js';
import * as teacherAnalyticsValidation from '../validations/teacher-analytics-validation.js';
import { asyncHandler } from '../utils/async-handler.js';
import { getAllStudents } from '../services/external/ether/get-all-students.js';
import { teacherTotalEnrolledAndQuizzesQuerySchema } from '../validations/analytics-validation.js';
import type {
  AnalyticsFiltersBodyInput,
  QuizAnalyticsScope,
} from '../services/db/analytics/quiz-analytics-service.js';
import {
  countQuizzesForAnalyticsScope,
  getTeacherQuizOverviewByScope,
  getTeacherQuizOverviewByScopeWithoutPagination,
  getSubjectPerformance,
  resolveTeacherAnalyticsScope,
  sumStudentAttemptTimeSecondsForAnalyticsScope,
} from '../services/db/analytics/quiz-analytics-service.js';
import { QUIZ_MODE } from '../utils/constants/quiz.js';
import { buildExcelBuffer, sendExcelDownload } from '../utils/ExcelConfig.js';

type TeacherAnalyticsSummary = {
  totalQuizzes: number;
  totalEnrolledStudents: number;
  totalTimeSpentByQuiz: number;
  classTeacherFor: unknown;
  techerTeachingSubjects: unknown;
};

const PLATFORM_SUBJECTS = [
  { key: 'science', label: 'Science' },
  { key: 'english', label: 'English' },
  { key: 'mathematics', label: 'Mathematics' },
  { key: 'social studies', label: 'Social Studies' },
] as const;

type PlatformSubjectKey = (typeof PLATFORM_SUBJECTS)[number]['key'];

const normalizeSubjectToPlatformGroup = (
  rawSubject: string
): PlatformSubjectKey | null => {
  const t = rawSubject.trim().toLowerCase();
  if (!t) return null;
  if (
    t.includes('social studies') ||
    t === 'geography' ||
    t === 'history' ||
    t.includes('evs')
  ) {
    return 'social studies';
  }
  if (
    t.includes('mathematics') ||
    t === 'math' ||
    t.startsWith('math ') ||
    t === 'maths'
  ) {
    return 'mathematics';
  }
  if (t.includes('english')) return 'english';
  if (t === 'science' || (t.includes('science') && !t.includes('social'))) {
    return 'science';
  }
  return null;
};

const formatSecondsToReadableTime = (totalSeconds?: number) => {
  if (!totalSeconds || totalSeconds <= 0) return '0m';

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const parts: string[] = [];

  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && hours === 0) parts.push(`${seconds}s`);

  return parts.join(' ');
};

const buildTeacherScopeFromQuery = (req: Request) => {
  const q = teacherTotalEnrolledAndQuizzesQuerySchema.parse(req.query);
  const includePracticeMode = q.showPracticeMode === 'true';
  const subjects =
    q.subjects.length > 0
      ? q.subjects
      : q.subject?.trim()
        ? [q.subject.trim()]
        : [];
  const modes = (
    q.modes.length > 0
      ? q.modes
      : q.mode?.trim()
        ? [q.mode.trim()]
        : [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST]
  ).filter(Boolean);
  if (includePracticeMode && !modes.includes(QUIZ_MODE.PRACTICE_MODE)) {
    modes.push(QUIZ_MODE.PRACTICE_MODE);
  }
  const teacherAnalysisMode: AnalyticsFiltersBodyInput['teacherAnalysisMode'] =
    q.teacherAnalysisMode ?? (subjects.length > 0 ? 'subject' : 'class');

  const body: AnalyticsFiltersBodyInput = {
    startDate: q.startDate,
    endDate: q.endDate,
    teacherAnalysisMode,
    grade: q.grade,
    division: q.division,
    subjects,
    modes,
    status: q.status,
    quizIds: q.quizIds,
  };

  return {
    q,
    resolution: resolveTeacherAnalyticsScope(req.user, body),
  };
};

/**
 * XLSX export sends filters in the body; merge with query so `resolveTeacherAnalyticsScope`
 * builds subject-mode `gradeDivisionSubjectSlices` for the selected class + subject (teacher must teach that subject there).
 */
function buildTeacherAnalyticsBodyForXlsx(
  req: Request,
  parsed: {
    startDate?: string;
    endDate?: string;
    subject?: string;
    grade?: string;
    division?: string;
    teacherAnalysisMode?: 'class' | 'subject';
  }
): AnalyticsFiltersBodyInput {
  const q = teacherTotalEnrolledAndQuizzesQuerySchema.parse(req.query);
  const subjects = parsed.subject?.trim()
    ? [parsed.subject.trim()]
    : q.subjects.length > 0
      ? q.subjects
      : q.subject?.trim()
        ? [q.subject.trim()]
        : [];
  const modes =
    q.modes.length > 0
      ? q.modes
      : q.mode?.trim()
        ? [q.mode.trim()]
        : [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST];
  const teacherAnalysisMode: AnalyticsFiltersBodyInput['teacherAnalysisMode'] =
    parsed.teacherAnalysisMode ??
    q.teacherAnalysisMode ??
    (subjects.length > 0 ? 'subject' : 'class');

  return {
    startDate: parsed.startDate ?? q.startDate,
    endDate: parsed.endDate ?? q.endDate,
    teacherAnalysisMode,
    grade: parsed.grade?.trim() || q.grade,
    division: parsed.division?.trim() ? [parsed.division.trim()] : q.division,
    subjects,
    modes,
    status: q.status,
    quizIds: q.quizIds,
  };
}

const getTeacherAnalyticsSummaryData = async (
  req: Request
): Promise<TeacherAnalyticsSummary> => {
  const { q, resolution } = buildTeacherScopeFromQuery(req);
  const teacherAnalysisMode =
    q.teacherAnalysisMode ?? (q.subjects.length > 0 ? 'subject' : 'class');

  let totalQuizzes = 0;
  let totalEnrolledStudents = 0;
  let totalTimeSpentByQuiz = 0;

  const schoolForEnrolled = req.user.school;
  if (teacherAnalysisMode === 'subject') {
    const requestedGrade = q.grade?.trim() ?? '';
    const requestedDivisions = new Set(
      (q.division ?? []).map(d => d.trim()).filter(Boolean)
    );
    const fallbackPairs = [
      ...(req.user.classTeacherFor ?? []),
      ...(req.user.classes ?? []),
    ]
      .filter(row => {
        const rowGrade = row.grade?.trim() ?? '';
        const rowDivision = row.division?.trim() ?? '';
        if (!rowGrade || !rowDivision) return false;
        if (requestedGrade && rowGrade !== requestedGrade) return false;
        if (
          requestedDivisions.size > 0 &&
          !requestedDivisions.has(rowDivision)
        ) {
          return false;
        }
        return true;
      })
      .map(row => ({
        grade: row.grade.trim(),
        division: row.division.trim(),
      }))
      .filter(
        (pair, index, arr) =>
          arr.findIndex(
            x => x.grade === pair.grade && x.division === pair.division
          ) === index
      );

    const pairsForEnrolled =
      resolution.ok && resolution.gradeDivisionPairs?.length
        ? resolution.gradeDivisionPairs
        : fallbackPairs;

    if (pairsForEnrolled.length === 1) {
      const [onlyPair] = pairsForEnrolled;
      const enrolledList = await getAllStudents({
        school: schoolForEnrolled,
        grade: onlyPair.grade,
        division: onlyPair.division,
      });
      totalEnrolledStudents = Array.isArray(enrolledList)
        ? enrolledList.length
        : 0;
    } else {
      totalEnrolledStudents = 0;
    }
  } else {
    let gradeForEnrolled = '';
    let divisionForEnrolled = '';
    const requestedDivisions = (q.division ?? [])
      .map(d => d.trim())
      .filter(Boolean);

    if (q.grade && requestedDivisions.length === 1) {
      gradeForEnrolled = q.grade;
      divisionForEnrolled = requestedDivisions[0];
    } else if (!q.grade && requestedDivisions.length === 0) {
      gradeForEnrolled = req.user.classes?.[0]?.grade ?? '';
      divisionForEnrolled = req.user.classes?.[0]?.division ?? '';
    }

    if (gradeForEnrolled && divisionForEnrolled) {
      const enrolledList = await getAllStudents({
        school: schoolForEnrolled,
        grade: gradeForEnrolled,
        division: divisionForEnrolled,
      });
      totalEnrolledStudents = Array.isArray(enrolledList)
        ? enrolledList.length
        : 0;
    } else {
      totalEnrolledStudents = 0;
    }
  }

  if (resolution.ok) {
    const { scope } = resolution;
    console.log('[getTotalEnrolledStudentsAndTotalQuizzes] scope:', scope);
    totalQuizzes = await countQuizzesForAnalyticsScope(
      scope,
      req.user.academicYear
    );
    totalTimeSpentByQuiz = await sumStudentAttemptTimeSecondsForAnalyticsScope(
      scope,
      req.user.academicYear
    );
  }

  return {
    totalQuizzes,
    totalEnrolledStudents,
    totalTimeSpentByQuiz,
    classTeacherFor: req.user.classTeacherFor?.[0],
    techerTeachingSubjects: req.user.classes,
  };
};

export const getTotalEnrolledStudentsAndTotalQuizzes = asyncHandler(
  async (req: Request, res: Response) => {
    const responseData = await getTeacherAnalyticsSummaryData(req);

    res.status(200).json({
      success: true,
      message: 'Teacher analytics data fetched successfully!',
      data: responseData,
    });
  },
  'teacher-analytics.getTotalEnrolledStudentsAndTotalQuizzes'
);

export const getTotalTimeSpentByQuiz = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      startDate,
      endDate,
      subject = '',
    } = teacherAnalyticsValidation.TotalTimeSpentByQuizTypeSchema.parse(
      req.query
    );

    const { grade, division } = req.user.classes?.[0] || {};
    const { school, curriculum } = req.user;

    const totalTimeSpentByQuiz =
      await studentAttemptService.getTotalTimeSpentByQuiz({
        school,
        curriculum: curriculum as string,
        grade: grade as string,
        division: division as string,
        startDate: startDate,
        endDate: endDate,
        subject,
      });

    res.status(200).json({
      success: true,
      message: 'Total time spent by quiz fetched successfully!',
      data: { totalTimeSpentByQuiz },
    });
  },
  'teacher-analytics.getTotalTimeSpentByQuiz'
);

export const getTeacherQuizsOverviewV2 = asyncHandler(
  async (req: Request, res: Response) => {
    const { q, resolution } = buildTeacherScopeFromQuery(req);
    const { page, limit } = req.pagination as PaginationInfo;
    const studentEtherIdFilter = q.studentEtherId?.trim();
    const hasStudentEtherIdFilter = Boolean(studentEtherIdFilter);
    const showPracticeModeOnly = q.showPracticeMode === 'true';
    const requestedModes = (
      q.modes.length > 0
        ? q.modes
        : q.mode?.trim()
          ? [q.mode.trim()]
          : [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST]
    ).filter(Boolean);
    const quizOverviewModes = showPracticeModeOnly
      ? [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST, QUIZ_MODE.PRACTICE_MODE]
      : requestedModes.filter(mode => mode !== QUIZ_MODE.PRACTICE_MODE).length >
          0
        ? requestedModes.filter(mode => mode !== QUIZ_MODE.PRACTICE_MODE)
        : [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST];

    if (!resolution.ok && !hasStudentEtherIdFilter) {
      res.status(200).json({
        success: true,
        message: 'Quiz overview fetched successfully!',
        data: [],
        pagination: {
          currentPage: page,
          totalPages: 0,
          totalCount: 0,
          limit,
        },
      });
      return;
    }

    let scopeForQuizOverview: QuizAnalyticsScope;

    if (hasStudentEtherIdFilter) {
      if (!resolution.ok) {
        res.status(200).json({
          success: true,
          message: 'Quiz overview fetched successfully!',
          data: [],
          pagination: {
            currentPage: page,
            totalPages: 0,
            totalCount: 0,
            limit,
          },
          totals: {
            averageScore: 0,
            attemptedCount: 0,
            assignedCount: 0,
          },
        });
        return;
      }
      const student = await fetchUserDetailsByEtherId(
        studentEtherIdFilter as string
      );
      const studentGrade = student.grade?.trim() ?? '';
      const studentDivision = student.division?.trim() ?? '';
      const scoped = resolution.scope as QuizAnalyticsScope & {
        studentEtherId?: string;
      };
      const scopedSlices = scoped.gradeDivisionSubjectSlices?.filter(
        slice =>
          slice.grade === studentGrade &&
          (!studentDivision || slice.division === studentDivision)
      );
      if (
        scoped.gradeDivisionSubjectSlices &&
        scoped.gradeDivisionSubjectSlices.length > 0 &&
        (!scopedSlices || scopedSlices.length === 0)
      ) {
        res.status(200).json({
          success: true,
          message: 'Quiz overview fetched successfully!',
          data: [],
          pagination: {
            currentPage: page,
            totalPages: 0,
            totalCount: 0,
            limit,
          },
          totals: {
            averageScore: 0,
            attemptedCount: 0,
            assignedCount: 0,
          },
        });
        return;
      }
      scopeForQuizOverview = {
        ...scoped,
        grade: studentGrade || scoped.grade,
        division: studentDivision ? [studentDivision] : scoped.division,
        gradeDivisionPairs: scoped.gradeDivisionPairs?.filter(
          pair =>
            pair.grade === (studentGrade || pair.grade) &&
            (!studentDivision || pair.division === studentDivision)
        ),
        gradeDivisionSubjectSlices: scopedSlices,
        modes: quizOverviewModes,
        createdByEtherId: undefined,
        omitQuizCreatorFilter: true,
        studentEtherId: studentEtherIdFilter,
      };
    } else {
      if (!resolution.ok) {
        throw new Error('Teacher scope resolution failed unexpectedly');
      }
      const scoped = resolution.scope as typeof resolution.scope & {
        studentEtherId?: string;
      };
      scoped.studentEtherId = q.studentEtherId;
      scoped.modes = quizOverviewModes;
      // scoped.createdByEtherId = undefined;
      // scoped.omitQuizCreatorFilter = true;
      scopeForQuizOverview = scoped;
    }

    console.log('[getTeacherQuizsOverviewV2] scopeForQuizOverview:', {
      ...scopeForQuizOverview,
      page,
      limit,
      searchKey: q.searchKey,
    });
    const result = await getTeacherQuizOverviewByScope(
      scopeForQuizOverview,
      {
        page,
        limit,
        searchKey: q.searchKey,
      },
      req.user?.academicYear
    );

    res.status(200).json({
      success: true,
      message: 'Quiz overview fetched successfully!',
      data: result.data,
      pagination: result.pagination,
      totals: result.totals,
    });
  },
  'teacher-analytics.getTeacherQuizsOverviewV2'
);

export const getSubjectWiseTotalAverageScore = asyncHandler(
  async (req: Request, res: Response) => {
    const { resolution } = buildTeacherScopeFromQuery(req);
    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Subject wise total average score fetched successfully!',
        data: { subjectWiseTotalAverageScore: [] },
      });
      return;
    }

    const scope = resolution.scope;
    const rows = await getSubjectPerformance(
      scope,
      [],
      {
        sortField: 'subject',
        sortOrder: 'asc',
      },
      req.user?.academicYear
    );

    const subjectsFromSlices =
      scope.gradeDivisionSubjectSlices?.flatMap(s => s.subjects) ?? [];
    const allowedSubjects = [
      ...new Set(
        (subjectsFromSlices.length > 0 ? subjectsFromSlices : scope.subjects)
          .map(s => s?.trim())
          .filter(Boolean)
      ),
    ];
    const allowedCanonicalSubjects = new Set<PlatformSubjectKey>(
      allowedSubjects
        .map(subject => normalizeSubjectToPlatformGroup(subject))
        .filter((subject): subject is PlatformSubjectKey => subject !== null)
    );

    const groupedByPlatformSubject = new Map<
      PlatformSubjectKey,
      { totalQuizzes: number; weightedAverageSum: number; weight: number }
    >();
    for (const row of rows) {
      const canonical = normalizeSubjectToPlatformGroup(row.subject);
      if (!canonical) continue;
      if (
        allowedCanonicalSubjects.size > 0 &&
        !allowedCanonicalSubjects.has(canonical)
      ) {
        continue;
      }
      const existing = groupedByPlatformSubject.get(canonical) ?? {
        totalQuizzes: 0,
        weightedAverageSum: 0,
        weight: 0,
      };
      const quizzesCreated = row.quizzesCreated ?? 0;
      existing.totalQuizzes += quizzesCreated;
      existing.weightedAverageSum += (row.avgScore ?? 0) * quizzesCreated;
      existing.weight += quizzesCreated;
      groupedByPlatformSubject.set(canonical, existing);
    }

    const subjectsToRender = PLATFORM_SUBJECTS.filter(
      ({ key }) =>
        allowedCanonicalSubjects.size === 0 || allowedCanonicalSubjects.has(key)
    );
    const filteredSubjectWiseTotalAverageScore = subjectsToRender.map(
      ({ key, label }) => {
        const grouped = groupedByPlatformSubject.get(key);
        const average =
          grouped && grouped.weight > 0
            ? Math.round((grouped.weightedAverageSum / grouped.weight) * 100) /
              100
            : 0;
        const totalQuizzes = grouped?.totalQuizzes ?? 0;
        return {
          subject: label,
          average,
          totalQuizzes,
          totalAverage: average,
        };
      }
    );

    const responseData = {
      subjectWiseTotalAverageScore: filteredSubjectWiseTotalAverageScore,
    };

    res.status(200).json({
      success: true,
      message: 'Subject wise total average score fetched successfully!',
      data: responseData,
    });
  },
  'teacher-analytics.getSubjectWiseTotalAverageScore'
);

export const getStudentPerformance = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      subject = '',
      quizId = '',
      studentName = '',
      startDate,
      endDate,
      export: exportParam,
      showPracticeMode = 'false',
      teacherAnalysisMode,
    } = teacherAnalyticsValidation.StudentPerformanceTypeSchema.parse(
      req.query
    );

    const { grade, division } = req.user.classes?.[0] || {};
    const { school, curriculum } = req.user;
    const isExport = exportParam === 'true';
    const isShowPracticeMode = showPracticeMode === 'true';
    const { page, limit } = req.pagination as PaginationInfo;

    const studentPerformance = await quizService.getStudentPerformance({
      school,
      curriculum: curriculum as string,
      grade: grade as string,
      division: division as string,
      startDate: startDate,
      endDate: endDate,
      subject,
      pageNumber: isExport ? 1 : page,
      limitNumber: isExport ? Number.MAX_SAFE_INTEGER : limit,
      quizId,
      studentName,
      skipPagination: isExport,
      showPracticeMode: isShowPracticeMode,
      teacherAnalysisMode: teacherAnalysisMode,
    });

    const totalQuizzes = await quizService.getTotalQuizzes(
      school,
      curriculum as string,
      grade as string,
      division as string,
      subject,
      startDate,
      endDate,
      isShowPracticeMode
    );
    const responseData = {
      studentPerformance: studentPerformance.data,
      totalQuizzes,
      quiz: quizId
        ? await quizService.getQuizById(quizId as string)
        : undefined,
    };

    res.status(200).json({
      success: true,
      message: 'Student performance fetched successfully!',
      data: responseData,
      ...(isExport ? {} : { pagination: studentPerformance.pagination }),
    });
  },
  'teacher-analytics.getStudentPerformance'
);

export const getStudentQuizsOverview = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      startDate,
      endDate,
      subject = '',
      quizTitle = '',
      studentEtherId = '',
      grade: gradeQuery = '',
      division: divisionQuery = '',
      export: exportParam,
      showPracticeMode = 'false',
    } = teacherAnalyticsValidation.StudentQuizsOverviewTypeSchema.parse(
      req.query
    );

    const { grade, division } = req.user.classes?.[0] || {};
    const { school, curriculum } = req.user;
    const { page, limit } = req.pagination as PaginationInfo;
    const isExport = exportParam === 'true';
    const isShowPraticeMode = showPracticeMode === 'true';

    const studentQuizsOverview = await quizService.getStudentQuizsOverview({
      quizTitle,
      school,
      curriculum: curriculum as string,
      grade: grade as string,
      division: division as string,
      startDate: startDate,
      endDate: endDate,
      subject,
      studentEtherId,
      page: isExport ? 1 : page,
      limit: isExport ? Number.MAX_SAFE_INTEGER : limit,
      gradeQuery,
      divisionQuery,
      skipPagination: isExport,
      showPracticeMode: isShowPraticeMode,
    });

    const responseData = {
      studentQuizsOverview: studentQuizsOverview,
      student: studentEtherId
        ? await fetchUserDetailsByEtherId(studentEtherId as string)
        : undefined,
    };

    res.status(200).json({
      success: true,
      message: 'Student quiz overview fetched successfully!',
      data: responseData,
      ...(isExport ? {} : { pagination: studentQuizsOverview.pagination }),
    });
  },
  'teacher-analytics.getStudentQuizsOverview'
);

export const getQuizOverviewWithStudentID = asyncHandler(
  async (req: Request, res: Response) => {
    const { studentEtherId, quizId = '' } =
      teacherAnalyticsValidation.QuizOverviewWithStudentIDTypeSchema.parse(
        req.query
      );

    const { page, limit } = req.pagination as PaginationInfo;

    const quizOverview = await quizService.getQuizsOverviewWithStudentID({
      studentEtherId: studentEtherId as string,
      quizId,
      page: page,
      limit: limit,
    });

    res.status(200).json({
      success: true,
      message: 'Quiz overview fetched successfully!',
      data: {
        ...quizOverview.quizData,
        pagination: quizOverview.pagination,
      },
    });
  },
  'teacher-analytics.getQuizOverviewWithStudentID'
);

export const generateXlsx = asyncHandler(
  async (req: Request, res: Response) => {
    const parsedBody = teacherAnalyticsValidation.generateXlsxBodySchema.parse(
      req.body
    );
    const {
      startDate,
      endDate,
      subject,
      grade,
      division,
      metrics,
      topPerformersAndBottomPerformers,
      timeAnalysis,
    } = parsedBody;

    const resolution = resolveTeacherAnalyticsScope(
      req.user,
      buildTeacherAnalyticsBodyForXlsx(req, parsedBody)
    );
    const quizOverviewResult = resolution.ok
      ? await getTeacherQuizOverviewByScopeWithoutPagination(resolution.scope)
      : { data: [] };

    const requestFiltersRows = [
      { label: 'Start Date', value: startDate ?? '-' },
      { label: 'End Date', value: endDate ?? '-' },
      { label: 'Subject', value: subject ?? '-' },
      { label: 'Grade', value: grade ?? '-' },
      { label: 'Division', value: division ?? '-' },
    ];

    const additionalTables: {
      title?: string;
      columns: { header: string; key: string }[];
      rows: Record<string, string | number>[];
    }[] = [];

    if (topPerformersAndBottomPerformers?.topPerformers?.length) {
      additionalTables.push({
        title: 'Top Performers',
        columns: [
          { header: 'Name', key: 'name' },
          { header: 'Average Score', key: 'avgScore' },
        ],
        rows: topPerformersAndBottomPerformers.topPerformers.map(item => ({
          name: item.name,
          avgScore: item.avgScore + '%',
        })),
      });
    }

    if (topPerformersAndBottomPerformers?.bottomPerformers?.length) {
      additionalTables.push({
        title: 'Bottom Performers',
        columns: [
          { header: 'Name', key: 'name' },
          { header: 'Average Score', key: 'avgScore' },
        ],
        rows: topPerformersAndBottomPerformers.bottomPerformers.map(item => ({
          name: item.name,
          avgScore: item.avgScore + '%',
        })),
      });
    }

    if (timeAnalysis?.timeAnalysis?.length) {
      additionalTables.push({
        title: 'Time Analysis',
        columns: [
          { header: 'Allowed Time', key: 'timeSpent' },
          { header: 'Average Time', key: 'avgTimeSpent' },
        ],
        rows: timeAnalysis.timeAnalysis.map(item => ({
          timeSpent: formatSecondsToReadableTime(item.timeSpent ?? 0),
          avgTimeSpent: formatSecondsToReadableTime(item.avgTimeSpent ?? 0),
        })),
      });
    }

    additionalTables.push({
      title: 'Quiz Overview',
      columns: [
        { header: 'Title', key: 'title' },
        { header: 'Classes', key: 'classes' },
        { header: 'Mode', key: 'mode' },
        { header: 'Average Score', key: 'averageScore' },
      ],
      rows:
        quizOverviewResult.data.length > 0
          ? quizOverviewResult.data.map(item => ({
              title: item.title,
              classes: item.classes,
              mode: item.mode,
              averageScore: item.averageScore + '%',
            }))
          : [
              {
                title: 'No quiz overview data',
                classes: '-',
                mode: '-',
                averageScore: 0,
              },
            ],
    });

    const { buffer, fileName } = await buildExcelBuffer({
      fileName: 'teacher-analytics-summary.xlsx',
      title: {
        text: 'Teacher Analytics Summary',
        mergeAcross: 2,
      },
      metrics: {
        columns: [
          { header: 'Metric', key: 'label' },
          { header: 'Value', key: 'value' },
        ],
        rows: [
          { label: 'Total Quizzes', value: metrics?.totalQuizzes ?? 0 },
          {
            label: 'Total Students',
            value: metrics?.totalStudents ?? 0,
          },
          {
            label: 'Class Average',
            value: metrics?.subjectAvgScore ?? 0,
          },
          {
            label: 'Time spent on the platform',
            value: formatSecondsToReadableTime(metrics?.timeSpent),
          },
        ],
      },
      table: {
        columns: [
          { header: 'Filter', key: 'label' },
          { header: 'Value', key: 'value' },
        ],
        rows: requestFiltersRows,
      },
      additionalTables,
    });

    sendExcelDownload(res, fileName, buffer);
  },
  'teacher-analytics.generateXlsx'
);
