import { Router } from 'express';
import * as defaultQuizConfigController from '../../controllers/default-quiz-config-controller.js';

const router = Router();

router.get('/', defaultQuizConfigController.getDefaultQuizConfig);

export default router;
