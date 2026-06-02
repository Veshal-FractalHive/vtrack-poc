import { Request, Response } from 'express';
import { PaginationInfo } from '../types/express.js';
import { asyncHandler } from '../utils/async-handler.js';
import {
  getAllStudents,
  sumEnrolledStudentsAcrossClassPairs,
} from '../services/external/ether/get-all-students.js';
import {
  analyticsFiltersBodySchema,
  teacherAnalyticsFiltersBodySchema,
  scoreTrendBodySchema,
  attemptRateBodySchema,
  studentSubjectPerformanceBodySchema,
  teacherScoreDistributionQuerySchema,
  highRiskThresholdQuerySchema,
  adminClassPerformanceOverviewBodySchema,
} from '../validations/analytics-validation.js';
import {
  buildQuizAnalyticsScope,
  emptyScoreDistributionForStep,
  getQuizCardMetrics,
  getTopPerformersOrStruggling,
  getQuestionAccuracy,
  getSubjectPerformance,
  getScoreDistribution,
  isQuizAllowedForTeacherScope,
  resolveTeacherAnalyticsScope,
  getTimeComparison,
  getScoreTrend,
  getStudentAttemptRate as getStudentAttemptRateMetrics,
  getLowPerformingClasses,
  getHighRiskStudents,
  getQuizStatusMetrics,
  getAdminClassPerformanceOverview,
} from '../services/db/analytics/quiz-analytics-service.js';
import { QUIZ_MODE, QUIZ_STATUS } from '../utils/constants/quiz.js';

const getPageLimitSort = (req: Request) => {
  const pagination = req.pagination as PaginationInfo | undefined;
  const page = pagination?.page ?? 1;
  const limit = pagination?.limit ?? 10;
  const sortField = (req.query.sortField as string) ?? 'avgScore';
  const sortOrderRaw = (
    (req.query.sortOrder as string) ?? 'desc'
  ).toLowerCase();
  const sortOrder = (
    sortOrderRaw === 'asc' || sortOrderRaw === 'desc' ? sortOrderRaw : 'desc'
  ) as 'asc' | 'desc';
  return {
    page,
    limit,
    sortField,
    sortOrder,
    type: req.query.type as 'excelled' | 'struggled',
  };
};

/** Teacher: POST /api/teacher/analytics/quiz-card-metrics */
export const getTeacherQuizCardMetrics = asyncHandler(
  async (req: Request, res: Response) => {
    const body = teacherAnalyticsFiltersBodySchema.parse(req.body);
    const resolution = resolveTeacherAnalyticsScope(req.user, body);

    const emptyQuizCard = {
      quizzesCreated: 0,
      enrolledCount: 0,
      totalParticipants: 0,
      participationRate: 0,
      completionRate: 0,
      avgStudentScore: 0,
      lowestStudentAverage: 0,
      highestStudentAverage: 0,
      totalTimeSpentSeconds: 0,
    };

    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Quiz card metrics fetched successfully!',
        data: emptyQuizCard,
      });
      return;
    }

    const { scope } = resolution;
    let enrolledCount: number;
    if (
      body.teacherAnalysisMode === 'subject' &&
      resolution.gradeDivisionPairs?.length
    ) {
      enrolledCount = await sumEnrolledStudentsAcrossClassPairs(
        scope.school,
        resolution.gradeDivisionPairs
      );
    } else {
      const divisionForEnrolled =
        scope.division[0] ?? req.user.classes?.[0]?.division ?? '';
      const gradeForEnrolled =
        scope.grade || (req.user.classes?.[0]?.grade ?? '');
      const enrolledList = await getAllStudents({
        school: scope.school,
        grade: gradeForEnrolled,
        division: divisionForEnrolled,
      });
      enrolledCount = Array.isArray(enrolledList) ? enrolledList.length : 0;
    }

    const modes =
      body.modes.length > 0
        ? body.modes
        : scope.quizIds.length > 0
          ? []
          : [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST];
    scope.modes = modes;
    const data = await getQuizCardMetrics(scope, enrolledCount);
    res.status(200).json({
      success: true,
      message: 'Quiz card metrics fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getTeacherQuizCardMetrics'
);

/** Admin: POST /api/admin/analytics/quiz-card-metrics */
export const getAdminQuizCardMetrics = asyncHandler(
  async (req: Request, res: Response) => {
    const body = analyticsFiltersBodySchema.parse(req.body);
    const scope = buildQuizAnalyticsScope('admin', req.user, body);
    const divisionForEnrolled = scope.division[0] ?? '';
    const enrolledList = await getAllStudents({
      school: scope.school,
      grade: scope.grade,
      division: divisionForEnrolled,
    });
    const enrolledCount = Array.isArray(enrolledList) ? enrolledList.length : 0;
    const data = await getQuizCardMetrics(scope, enrolledCount);
    res.status(200).json({
      success: true,
      message: 'Quiz card metrics fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getAdminQuizCardMetrics'
);

/** Teacher: POST /api/teacher/analytics/student-performance */
export const getTeacherTopPerformers = asyncHandler(
  async (req: Request, res: Response) => {
    const body = teacherAnalyticsFiltersBodySchema.parse(req.body);
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const resolution = resolveTeacherAnalyticsScope(req.user, body);
    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Student performance fetched successfully!',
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
    const result = await getTopPerformersOrStruggling(resolution.scope, {
      sortOrder: sortOrder as 'asc' | 'desc',
      page,
      limit,
      sortField: sortField || 'avgScore',
    });
    res.status(200).json({
      success: true,
      message: 'Student performance fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getTeacherTopPerformers'
);

/** Teacher: POST /api/teacher/analytics/top-struggling */
export const getTeacherTopStruggling = asyncHandler(
  async (req: Request, res: Response) => {
    const body = teacherAnalyticsFiltersBodySchema.parse(req.body);
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const resolution = resolveTeacherAnalyticsScope(req.user, body);
    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Top struggling students fetched successfully!',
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
    const result = await getTopPerformersOrStruggling(resolution.scope, {
      sortOrder: (sortOrder as 'asc' | 'desc') || 'asc',
      page,
      limit,
      sortField: sortField || 'avgScore',
    });
    res.status(200).json({
      success: true,
      message: 'Top struggling students fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getTeacherTopStruggling'
);

/** Admin: POST /api/admin/analytics/top-performers */
export const getAdminTopPerformers = asyncHandler(
  async (req: Request, res: Response) => {
    const body = analyticsFiltersBodySchema.parse(req.body);
    const scope = buildQuizAnalyticsScope('admin', req.user, body);
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const result = await getTopPerformersOrStruggling(scope, {
      sortOrder: sortOrder as 'asc' | 'desc',
      page,
      limit,
      sortField: sortField || 'avgScore',
    });
    res.status(200).json({
      success: true,
      message: 'Top performers fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getAdminTopPerformers'
);

/** Admin: POST /api/admin/analytics/top-struggling */
export const getAdminTopStruggling = asyncHandler(
  async (req: Request, res: Response) => {
    const body = analyticsFiltersBodySchema.parse(req.body);
    const scope = buildQuizAnalyticsScope('admin', req.user, body);
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const result = await getTopPerformersOrStruggling(scope, {
      sortOrder: (sortOrder as 'asc' | 'desc') || 'asc',
      page,
      limit,
      sortField: sortField || 'avgScore',
    });
    res.status(200).json({
      success: true,
      message: 'Top struggling students fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getAdminTopStruggling'
);

/** Teacher: POST /api/teacher/analytics/question-accuracy */
export const getTeacherQuestionAccuracy = asyncHandler(
  async (req: Request, res: Response) => {
    const body = teacherAnalyticsFiltersBodySchema.parse(req.body);
    const { page, limit, sortField, sortOrder, type } = getPageLimitSort(req);
    console.log(getPageLimitSort(req), 'body');
    const resolution = resolveTeacherAnalyticsScope(req.user, body);
    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Question accuracy fetched successfully!',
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
    const result = await getQuestionAccuracy(resolution.scope, {
      page,
      limit,
      sortField: sortField || 'correctRate',
      sortOrder: (sortOrder as 'asc' | 'desc') || 'asc',
      type,
    });
    console.log(result, '---2-->', sortOrder);
    res.status(200).json({
      success: true,
      message: 'Question accuracy fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getTeacherQuestionAccuracy'
);

/** Teacher: POST /api/teacher/analytics/subject-performance */
export const getTeacherSubjectPerformance = asyncHandler(
  async (req: Request, res: Response) => {
    const body = teacherAnalyticsFiltersBodySchema.parse(req.body);
    const resolution = resolveTeacherAnalyticsScope(req.user, body);
    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Subject performance fetched successfully!',
        data: [],
      });
      return;
    }
    const { scope } = resolution;

    const sortField = (req.query.sortField as string) ?? 'avgScore';
    const sortOrder = ((req.query.sortOrder as string) ?? 'desc') as
      | 'asc'
      | 'desc';
    const data = await getSubjectPerformance(
      scope,
      body.studentEtherIds ?? [],
      {
        sortField,
        sortOrder,
      }
    );
    res.status(200).json({
      success: true,
      message: 'Subject performance fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getTeacherSubjectPerformance'
);

/** Teacher: GET /api/teacher/analytics/score-distribution */
export const getTeacherScoreDistribution = asyncHandler(
  async (req: Request, res: Response) => {
    const q = teacherScoreDistributionQuerySchema.parse(req.query);

    if (q.teacherAnalysisMode === undefined) {
      const data = await getScoreDistribution(q.quizId, q.step);
      res.status(200).json({
        success: true,
        message: 'Score distribution fetched successfully!',
        data,
      });
      return;
    }

    const body = teacherAnalyticsFiltersBodySchema.parse({
      startDate: q.startDate,
      endDate: q.endDate,
      subjects: q.subjects ?? [],
      modes: q.modes ?? [],
      grade: q.grade,
      division: q.division ?? [],
      teacherAnalysisMode: q.teacherAnalysisMode,
      quizIds: [],
      status: [],
      studentEtherIds: [],
    });

    const resolution = resolveTeacherAnalyticsScope(req.user, body);
    if (
      !resolution.ok ||
      !(await isQuizAllowedForTeacherScope(q.quizId, resolution.scope))
    ) {
      res.status(200).json({
        success: true,
        message: 'Score distribution fetched successfully!',
        data: emptyScoreDistributionForStep(q.step),
      });
      return;
    }

    const data = await getScoreDistribution(q.quizId, q.step);
    res.status(200).json({
      success: true,
      message: 'Score distribution fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getTeacherScoreDistribution'
);

/** Teacher: POST /api/teacher/analytics/time-comparison */
export const getTeacherTimeComparison = asyncHandler(
  async (req: Request, res: Response) => {
    const body = teacherAnalyticsFiltersBodySchema.parse(req.body);
    const modes =
      body.modes.length > 0
        ? body.modes
        : [QUIZ_MODE.QUICK_QUIZ, QUIZ_MODE.UNIT_TEST];
    const teacherAnalysisMode =
      req.body?.teacherAnalysisMode === undefined && body.subjects.length > 0
        ? 'subject'
        : body.teacherAnalysisMode;
    const normalizedBody = {
      ...body,
      modes,
      teacherAnalysisMode,
    };
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const resolution = resolveTeacherAnalyticsScope(req.user, normalizedBody);
    if (!resolution.ok) {
      res.status(200).json({
        success: true,
        message: 'Time comparison fetched successfully!',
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

    const result = await getTimeComparison(resolution.scope, {
      page,
      limit,
      sortField: sortField || 'percentOfAllowed',
      sortOrder: (sortOrder as 'asc' | 'desc') || 'desc',
    });
    res.status(200).json({
      success: true,
      message: 'Time comparison fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getTeacherTimeComparison'
);

/** Student/Parent: POST /api/student/analytics/score-trend */
export const getStudentScoreTrend = asyncHandler(
  async (req: Request, res: Response) => {
    const body = scoreTrendBodySchema.parse(req.body);
    const scope = {
      startDate: body.startDate,
      endDate: body.endDate,
      subjects: body.subjects ?? [],
      modes: body.modes ?? [],
    };
    const data = await getScoreTrend(req.user.etherId, scope);
    res.status(200).json({
      success: true,
      message: 'Score trend fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getStudentScoreTrend'
);

/** Student: POST /api/student/analytics/quiz-summary */
export const getStudentAttemptRate = asyncHandler(
  async (req: Request, res: Response) => {
    const body = attemptRateBodySchema.parse(req.body);
    const scope = {
      startDate: body.startDate,
      endDate: body.endDate,
      subjects: body.subjects ?? [],
      modes: body.modes ?? [],
    };
    const data = await getStudentAttemptRateMetrics(
      req.user.etherId,
      {
        school: req.user.school,
        curriculum: req.user.curriculum ?? '',
        grade: req.user.grade ?? '',
        division: req.user.division ?? '',
      },
      scope
    );
    res.status(200).json({
      success: true,
      message: 'Attempt rate fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getStudentAttemptRate'
);

/** Student: POST /api/student/analytics/subject-performance */
export const getStudentSubjectPerformance = asyncHandler(
  async (req: Request, res: Response) => {
    const body = studentSubjectPerformanceBodySchema.parse(req.body);
    const statusFilter =
      body.status && body.status.length > 0
        ? body.status
        : [QUIZ_STATUS.APPROVED as string];
    const scope = {
      school: req.user.school,
      curriculum: req.user.curriculum ?? '',
      grade: req.user.grade ?? '',
      division: req.user.division ? [req.user.division] : [],
      startDate: body.startDate,
      endDate: body.endDate,
      subjects: body.subjects ?? [],
      quizIds: body.quizIds ?? [],
      modes: body.modes ?? [],
      status: statusFilter,
      createdByEtherId: undefined,
      teacherEtherIds: [],
    };
    const sortField = (req.query.sortField as string) ?? 'avgScore';
    const sortOrder = ((req.query.sortOrder as string) ?? 'desc') as
      | 'asc'
      | 'desc';
    const data = await getSubjectPerformance(scope, [req.user.etherId], {
      sortField,
      sortOrder,
    });
    const attemptedOnlyData = data.filter(item => item.completedQuizzes > 0);
    res.status(200).json({
      success: true,
      message: 'Subject performance fetched successfully!',
      data: attemptedOnlyData,
    });
  },
  'dashboard-analytics.getStudentSubjectPerformance'
);

export const getAdminDashboardSummary = asyncHandler(
  async (req: Request, res: Response) => {
    const school = req.user.school;
    const academicYear = req.user.academicYear;

    const data = await getQuizStatusMetrics(school, academicYear);

    res.status(200).json({
      success: true,
      message: 'Admin dashboard summary fetched successfully!',
      data,
    });
  },
  'dashboard-analytics.getAdminDashboardSummary'
);

/** Admin: POST /api/admin/analytics/class-performance-overview */
export const getAdminClassPerformanceOverviewList = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const body = adminClassPerformanceOverviewBodySchema.parse(req.body);
    const normalizedSortField =
      sortField === 'avgScore' ? 'classAverage' : sortField;
    const data = await getAdminClassPerformanceOverview(
      req.user.school,
      req.user.academicYear,
      {
        page,
        limit,
        sortField: normalizedSortField || 'classAverage',
        sortOrder: (sortOrder as 'asc' | 'desc') || 'desc',
      },
      body
    );

    res.status(200).json({
      success: true,
      message: 'Admin class performance overview fetched successfully!',
      data: data.data,
      pagination: data.pagination,
    });
  },
  'dashboard-analytics.getAdminClassPerformanceOverviewList'
);

/** Admin: POST /api/admin/analytics/low-performing-classes */
export const getAdminLowPerformingClasses = asyncHandler(
  async (req: Request, res: Response) => {
    const body = analyticsFiltersBodySchema.parse(req.body);
    const scope = buildQuizAnalyticsScope('admin', req.user, body);
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const result = await getLowPerformingClasses(scope, {
      page,
      limit,
      sortField: sortField || 'avgScore',
      sortOrder: (sortOrder as 'asc' | 'desc') || 'asc',
    });
    res.status(200).json({
      success: true,
      message: 'Low performing classes fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getAdminLowPerformingClasses'
);

/** Admin: POST /api/admin/analytics/high-risk-students */
export const getAdminHighRiskStudents = asyncHandler(
  async (req: Request, res: Response) => {
    const body = analyticsFiltersBodySchema.parse(req.body);
    const query = highRiskThresholdQuerySchema.parse(req.query);
    const baseScope = buildQuizAnalyticsScope('admin', req.user, body);
    const hasBodyDivision =
      Array.isArray(body.division) && body.division.length > 0;
    const scope = {
      ...baseScope,
      // For admin high-risk listing, do not implicitly restrict to admin's default class.
      // Apply grade/division only when explicitly provided in the request body.
      grade: body.grade ?? '',
      division: hasBodyDivision ? body.division : [],
      // Academic year is the default date window; explicit body dates override it.
      startDate: baseScope.startDate ?? req.user.academicYear?.from,
      endDate: baseScope.endDate ?? req.user.academicYear?.to,
    };
    const { page, limit, sortField, sortOrder } = getPageLimitSort(req);
    const result = await getHighRiskStudents(scope, {
      threshold: query.threshold,
      page,
      limit,
      sortField: sortField || 'avgScore',
      sortOrder: (sortOrder as 'asc' | 'desc') || 'asc',
    });
    res.status(200).json({
      success: true,
      message: 'High risk students fetched successfully!',
      data: result.data,
      pagination: result.pagination,
    });
  },
  'dashboard-analytics.getAdminHighRiskStudents'
);
