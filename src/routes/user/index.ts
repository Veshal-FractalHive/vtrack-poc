import { Router } from 'express';
import { getUserDetails } from '../../controllers/user-controller.js';

const router = Router();

router.use('/:id', getUserDetails);

export default router;
