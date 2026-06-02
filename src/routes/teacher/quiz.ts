import { Router } from 'express';
import * as quizController from '../../controllers/quiz-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.get('/:quizId', quizController.getQuizById);
router.post('/', quizController.createQuiz);
router.put(
  '/:quizId/review-status',
  quizController.updatePracticeModeQuizReviewStatus
);
router.put('/:quizId', quizController.updateQuizScheduleSettings);
router.delete('/:quizId', quizController.deleteQuiz);
router.get(
  '/:quizId/questions',
  paginationMiddleware,
  quizController.getQuizQuestionsByQuizId
);

export default router;
