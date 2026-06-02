import { Router } from 'express';
import { studentOrTeacherAuth } from '../middlewares/auth/student-or-teacher-auth.js';
import * as weeklyReportController from '../controllers/weekly-report-controller.js';

const router = Router();

router.use(studentOrTeacherAuth);

router.post('/', weeklyReportController.listWeeklyReports);

router.post('/download', weeklyReportController.getWeeklyReportDownloadUrl);

router.post('/download-zip', weeklyReportController.downloadAllReportsAsZip);

export default router;
