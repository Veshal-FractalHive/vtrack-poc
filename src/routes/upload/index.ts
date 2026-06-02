import { Router } from 'express';
import multipartRoutes from './multipart.js';

const router = Router();

router.use('/multipart', multipartRoutes);

export default router;
