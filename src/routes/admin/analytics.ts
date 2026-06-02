import { Router } from 'express';
import * as dashboardAnalyticsController from '../../controllers/dashboard-analytics-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.post(
  '/quiz-card-metrics',
  dashboardAnalyticsController.getAdminQuizCardMetrics
);
router.post(
  '/top-performers',
  paginationMiddleware,
  dashboardAnalyticsController.getAdminTopPerformers
);
router.post(
  '/top-struggling',
  paginationMiddleware,
  dashboardAnalyticsController.getAdminTopStruggling
);
router.get(
  '/dashboard-summary',
  dashboardAnalyticsController.getAdminDashboardSummary
);
router.post(
  '/class-performance-overview',
  paginationMiddleware,
  dashboardAnalyticsController.getAdminClassPerformanceOverviewList
);
router.post(
  '/low-performing-classes',
  paginationMiddleware,
  dashboardAnalyticsController.getAdminLowPerformingClasses
);
router.post(
  '/high-risk-students',
  paginationMiddleware,
  dashboardAnalyticsController.getAdminHighRiskStudents
);

export default router;
