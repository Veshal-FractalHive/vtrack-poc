import { Router } from 'express';
import * as messageTemplateController from '../../controllers/message-template-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.get(
  '/:messageTemplateType',
  paginationMiddleware,
  messageTemplateController.getAllTemplateMessage
);
router.get(
  '/:messageTemplateType/:messageTemplateTypeCategory',
  messageTemplateController.getAllTemplateMessageByCategory
);
router.get(
  '/:messageTemplateType/:messageTemplateTypeCategory/generate',
  messageTemplateController.generateTemplateMessage
);
router.post(
  '/:messageTemplateType',
  messageTemplateController.createTemplateMessages
);
router.put(
  '/:messageTemplateId/status',
  messageTemplateController.updateTemplateMessageStatus
);
router.put(
  '/:messageTemplateId/deactivate',
  messageTemplateController.deactivateTemplateMessage
);
router.delete(
  '/:messageTemplateId',
  messageTemplateController.deleteTemplateMessage
);

export default router;
