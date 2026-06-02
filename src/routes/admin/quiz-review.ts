import { Router } from 'express';
import * as quizReviewController from '../../controllers/quiz-review-controller.js';
import * as quizController from '../../controllers/quiz-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.get('/', paginationMiddleware, quizReviewController.getQuizReview);
router.get('/:quizId', quizReviewController.getQuizById);
router.put('/:quizId', quizReviewController.updateQuizStatus);
router.put('/:quizId/update-timing', quizController.updateQuizScheduleSettings);

export default router;
