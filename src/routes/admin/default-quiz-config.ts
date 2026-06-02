import { Router } from 'express';
import * as defaultQuizConfigController from '../../controllers/default-quiz-config-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

// router.use(adminAuthMiddleware);
router.get('/', defaultQuizConfigController.getDefaultQuizConfig);
router.get(
  '/all',
  paginationMiddleware,
  defaultQuizConfigController.getAllDefaultQuizConfigs
);
router.get('/:id', defaultQuizConfigController.getDefaultQuizConfigById); // Not used  by frontend
router.post('/', defaultQuizConfigController.createDefaultQuizConfig);
router.put('/:id', defaultQuizConfigController.updateDefaultQuizConfigById);

export default router;
