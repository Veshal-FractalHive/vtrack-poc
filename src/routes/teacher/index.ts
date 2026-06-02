import { Router } from 'express';
import questionsRoutes from './questions.js';
import quizRoutes from './quiz.js';
import dashboardRoutes from './dashboard.js';
import defaultQuizConfigRoutes from './default-quiz-config.js';
import configRoutes from './config.js';
import analyticsRoutes from './analytics.js';
import modelsRoutes from './models.js';
import * as teacherClassesController from '../../controllers/teacher-classes-controller.js';
const router = Router();

router.use('/dashboard', dashboardRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/default-quiz-config', defaultQuizConfigRoutes);
router.use('/quiz', quizRoutes);
router.use('/questions', questionsRoutes);
router.use('/config', configRoutes);
router.use('/models', modelsRoutes);
router.get('/curriculums', teacherClassesController.getCurriculums);
router.get('/grades/:curriculum', teacherClassesController.getGrades);
router.get(
  '/divisions/:grade/:curriculum',
  teacherClassesController.getDivisions
);
router.get(
  '/subjects/:curriculum/:grade/:division',
  teacherClassesController.getSubjects
);

export default router;
