import { Router } from 'express';
import * as modelController from '../../controllers/model-controller.js';

const router = Router();

router.get('/', modelController.getModels);

export default router;
