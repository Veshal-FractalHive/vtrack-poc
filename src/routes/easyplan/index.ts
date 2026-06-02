import { Router } from 'express';
import * as easyplanController from '../../controllers/easyplan-controller.js';

const router = Router();

router.get('/chapters/relevant', easyplanController.getChapters);
router.post('/lessonPlans/relevant', easyplanController.getLessonPlans);
router.get('/curriculums', easyplanController.getCurriculums);
router.get('/grades', easyplanController.getGrades);
router.get('/divisions/:grade', easyplanController.getDivisions);
router.get(
  '/subjects/:curriculum/:grade/:division',
  easyplanController.getSubjects
);

export default router;
