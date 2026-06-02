import { Router } from 'express';
import * as dashboardAnalyticsController from '../../controllers/dashboard-analytics-controller.js';

const router = Router();

router.post('/score-trend', dashboardAnalyticsController.getStudentScoreTrend);
router.post(
  '/quiz-summary',
  dashboardAnalyticsController.getStudentAttemptRate
);
router.post(
  '/subject-performance',
  dashboardAnalyticsController.getStudentSubjectPerformance
);

export default router;
