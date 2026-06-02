import { Router } from 'express';
import * as reportScheduleController from '../../controllers/report-schedule-controller.js';
import { paginationMiddleware } from '../../middlewares/pagination.js';

const router = Router();

router.get('/check-config', reportScheduleController.checkConfig);
// TODO: remove the below route after testing
router.get('/complete/pdf', reportScheduleController.getCompleteReport);
router.get(
  '/',
  paginationMiddleware,
  reportScheduleController.getAllReportSchedules
);
router.get('/statistics', reportScheduleController.getReportStatistics);
router.get('/:id', reportScheduleController.getReportScheduleById);
router.post('/', reportScheduleController.createReportSchedule);
router.put('/:id', reportScheduleController.updateReportSchedule);
router.delete('/:id', reportScheduleController.deleteReportSchedule);

export default router;
