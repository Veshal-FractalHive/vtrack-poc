import { Router } from 'express';
import * as analyticsController from '../../controllers/teacher-analytics.js';
import * as dashboardAnalyticsController from '../../controllers/dashboard-analytics-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';
import { classTeacherAuth } from '../../middlewares/auth/teacher-auth.js';

const router = Router();

router.get(
  '/total-enrolled-students-and-total-quizzes',
  analyticsController.getTotalEnrolledStudentsAndTotalQuizzes
);

router.get(
  '/total-time-spent-by-quiz',
  analyticsController.getTotalTimeSpentByQuiz
);

router.get(
  '/subject-wise-total-average-score',
  classTeacherAuth,
  analyticsController.getSubjectWiseTotalAverageScore
);

router.get(
  '/students-performance',
  paginationMiddleware,
  analyticsController.getStudentPerformance
);

router.get(
  '/quizs-overview',
  paginationMiddleware,
  analyticsController.getStudentQuizsOverview
);
router.get(
  '/quizs-overview-v2',
  paginationMiddleware,
  analyticsController.getTeacherQuizsOverviewV2
);

router.get(
  '/quiz-overview-with-student-id',
  paginationMiddleware,
  analyticsController.getQuizOverviewWithStudentID
);

// Dashboard analytics (contract: docs/api-contracts/quiz-analytics.md)
router.post(
  '/quiz-card-metrics',
  dashboardAnalyticsController.getTeacherQuizCardMetrics
);
router.post(
  '/student-performance',
  paginationMiddleware,
  dashboardAnalyticsController.getTeacherTopPerformers
);
router.post(
  '/top-struggling',
  paginationMiddleware,
  dashboardAnalyticsController.getTeacherTopStruggling
);
router.post(
  '/question-accuracy',
  paginationMiddleware,
  dashboardAnalyticsController.getTeacherQuestionAccuracy
);
router.post(
  '/subject-performance',
  dashboardAnalyticsController.getTeacherSubjectPerformance
);
router.get(
  '/score-distribution',
  dashboardAnalyticsController.getTeacherScoreDistribution
);
router.post(
  '/time-comparison',
  paginationMiddleware,
  dashboardAnalyticsController.getTeacherTimeComparison
);
router.post('/generate-analytics-xlsx', analyticsController.generateXlsx);

export default router;
