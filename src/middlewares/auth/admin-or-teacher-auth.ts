import { fetchUserDetailsByEtherId } from '../../services/external/user/user-service.js';
import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../utils/AppError.js';

const adminOrTeacherAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const etherId = req.get('etherId') || '';
    if (!etherId) {
      throw new AppError('Ether ID is required', 400);
    }
    const userDetails = await fetchUserDetailsByEtherId(etherId);
    req.user = userDetails;
    if (userDetails.role !== 'admin' && userDetails.role !== 'teacher') {
      throw new AppError('Unauthorized', 401);
    }
    next();
  } catch (error) {
    next(error);
  }
};

export default adminOrTeacherAuth;
