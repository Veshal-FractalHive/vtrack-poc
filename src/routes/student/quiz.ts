import { Router } from 'express';
import * as quizController from '../../controllers/quiz-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.get(
  '/',
  paginationMiddleware,
  quizController.getStudentQuizByAccademicYear
);
router.get(
  '/status',
  paginationMiddleware,
  quizController.getStudenQuizByStatus
);
router.get(
  '/expired-quizzes',
  paginationMiddleware,
  quizController.getExpiredQuizzesForStudent
);
router.get('/summary', quizController.getStudentQuizSummary);
router.put('/practice-mode/:quizId', quizController.updatePracticeModeQuiz);
router.put('/:quizId/status', quizController.updateStudentAttemptQuizStatus);
router.get(
  '/:quizId/attempted-questions',
  paginationMiddleware,
  quizController.getStudentAttemptedQuestionsPaginated
);
router.get('/:quizId', quizController.getStudentQuizById);
router.get('/:quizId/questions', quizController.getQuizQuestionsByQuizId);
router.get(
  '/:quizId/student-attempts/:mode',
  quizController.getStudentAttemptsByQuizId
);
router.post(
  '/:quizId/question/:questionId',
  quizController.submitQuestionAnswer
);
router.put('/:quizId/update-timing', quizController.updateTiming);

export default router;
