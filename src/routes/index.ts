import { Router } from 'express';
import adminRoutes from './admin/index.js';
import userRoutes from './user/index.js';
import teacherRoutes from './teacher/index.js';
import easyplanRoutes from './easyplan/index.js';
import studentRoutes from './student/index.js';
import etherRoutes from './ether/index.js';
import uploadRoutes from './upload/index.js';
import weeklyReportsRoutes from './weekly-reports.js';
import etherAuth from '../middlewares/auth/ether-auth.js';
import teacherAuth from '../middlewares/auth/teacher-auth.js';
import adminAuth from '../middlewares/auth/admin-auth.js';
import adminOrTeacherAuth from '../middlewares/auth/admin-or-teacher-auth.js';
import studentAuth from '../middlewares/auth/student-auth.js';

const router = Router();

router.use('/user', userRoutes);
router.use('/admin', adminAuth, adminRoutes);
router.use('/teacher', teacherAuth, teacherRoutes);
router.use('/student', studentAuth, studentRoutes);
router.use('/reports', weeklyReportsRoutes);
router.use('/easyplan', adminOrTeacherAuth, easyplanRoutes);
router.use('/ether', etherAuth, etherRoutes);
router.use('/upload', teacherAuth, uploadRoutes);

export default router;
