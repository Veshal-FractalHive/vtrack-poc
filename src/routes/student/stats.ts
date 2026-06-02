import { Router } from 'express';
import * as studentAttemptController from '../../controllers/student-attempt-controller.js';

const router = Router();

router.get('/subject', studentAttemptController.getStudentSubjectStats);
router.get(
  '/subject/:subject',
  studentAttemptController.getStudentSubjectStatsBySubject
);
router.get(
  '/total-attended-quizzes',
  studentAttemptController.getTotalAttendedQuizzes
);
router.get(
  '/total-quiz-average-time-taken',
  studentAttemptController.getTotalQuizAverageTimeTaken
);

export default router;
