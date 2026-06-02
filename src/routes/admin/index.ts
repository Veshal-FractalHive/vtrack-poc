import { Router } from 'express';
import defaultQuizConfigRoutes from './default-quiz-config.js';
import reportsRoutes from './reports.js';
import messageTemplatesRoutes from './message-templates.js';
import quizReviewRoutes from './quiz-review.js';
import systemPromptsRoutes from './system-prompts.js';
import analyticsRoutes from './analytics.js';
import { getSchools } from '../../controllers/easyplan-controller.js';
import modelsRoutes from './models.js';

const router = Router();

router.get('/schools', getSchools);
router.use('/analytics', analyticsRoutes);
router.use('/default-quiz-config', defaultQuizConfigRoutes);
router.use('/reports', reportsRoutes);
router.use('/message-templates', messageTemplatesRoutes);
router.use('/quiz-review', quizReviewRoutes);
router.use('/system-prompts', systemPromptsRoutes);
router.use('/models', modelsRoutes);

export default router;
