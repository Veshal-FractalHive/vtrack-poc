import { Router } from 'express';
import * as systemPromptsController from '../../controllers/system-prompts-controller.js';

const router = Router();

router.get('/', systemPromptsController.listSystemPrompts);
router.put('/:name', systemPromptsController.updateSystemPrompt);

export default router;
