import { Router, Request, Response, NextFunction } from 'express';

const router = Router();

router.get('/divisions', (req: Request, res: Response, next: NextFunction) => {
  try {
    const divisions = req.user.classes;
    res.status(200).json({
      success: true,
      message: 'Divisions fetched successfully!',
      data: divisions,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
