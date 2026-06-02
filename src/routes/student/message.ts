import { Router } from 'express';
import * as messageTemplateController from '../../controllers/message-template-controller.js';

const router = Router();

router.get('/', messageTemplateController.getTemplateMessageBySchool);

export default router;
