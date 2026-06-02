import { Router } from 'express';
import * as etherController from '../../controllers/ether-controller.js';

const router = Router();

router.get(
  '/scores/:studentEtherId/:academicYear',
  etherController.getStudentScores
);

export default router;
