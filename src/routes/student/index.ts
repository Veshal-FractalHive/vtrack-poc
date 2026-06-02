import { Router } from 'express';
import quizRoutes from './quiz.js';
import dashboardRoutes from './dashboard.js';
import statsRoutes from './stats.js';
import messageRoutes from './message.js';
import ftueRoutes from './ftue.js';
import analyticsRoutes from './analytics.js';

const router = Router();

router.use('/dashboard', dashboardRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/quiz', quizRoutes);
router.use('/stats', statsRoutes);
router.use('/messages', messageRoutes);
router.use('/ftue', ftueRoutes);

export default router;
