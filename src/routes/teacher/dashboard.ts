import { Router } from 'express';
import * as dashboardController from '../../controllers/teacher-dashboard.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.get(
  '/',
  paginationMiddleware,
  dashboardController.getTeacherDashboardData
);

export default router;
