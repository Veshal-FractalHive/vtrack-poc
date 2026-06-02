import { Router } from 'express';
import * as streakController from '../../controllers/streak-controller.js';
import * as studentAttemptController from '../../controllers/student-attempt-controller.js';

const router = Router();

router.get('/streak', streakController.getStudentStreak);
router.get('/student-stats', studentAttemptController.getStudentStats);
router.get(
  '/total-hours-spent',
  studentAttemptController.getStudentQuizHoursSpent
);
router.get(
  '/total-average-score',
  studentAttemptController.getStudentAverageScore
);
router.get(
  '/quiz-stats/:quizId',
  studentAttemptController.getStudentQuizStatsByQuizId
);

export default router;
