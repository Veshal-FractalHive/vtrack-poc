import { Router } from 'express';
import * as modelController from '../../controllers/model-controller.js';

const router = Router();

router.get('/', modelController.getAdminModels);
router.patch('/:name', modelController.updateAdminModelFlags);

export default router;
