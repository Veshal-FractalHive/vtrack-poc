import { Router } from 'express';
import * as ftueController from '../../controllers/first-time-user-experience-controller.js';

const router = Router();

router.get('/', ftueController.getFirstTimeUserExperience);

router.post('/', ftueController.upsertFirstTimeUserExperience);

export default router;
