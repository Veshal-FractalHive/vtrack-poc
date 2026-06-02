import { Router } from 'express';
import * as questionController from '../../controllers/question-controller.js';
import { uploadImage } from '../../config/multer.js';

const router = Router();

router.get('/:questionId', questionController.getQuestionById);
router.post('/', uploadImage, questionController.createQuestion);
router.put('/:questionId', uploadImage, questionController.updateQuestion);
router.delete(
  '/:questionId',
  questionController.deleteQuestionByIdAndReturnRemainingQuestions
);
router.put('/regenerate/:questionId', questionController.regenerateQuestion);
router.put('/re-order/:quizId', questionController.reorderQuestions);

export default router;
