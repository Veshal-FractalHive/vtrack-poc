import { Request, Response, NextFunction } from 'express';
import { fetchUserDetailsByEtherId } from '../../services/external/user/user-service.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Auth middleware that allows either student or teacher. Sets req.user from etherId header.
 */
export const studentOrTeacherAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userDetails = await fetchUserDetailsByEtherId(
      req.get('etherId') || req.get('etherid') || ''
    );
    req.user = userDetails;
    if (userDetails.role !== 'student' && userDetails.role !== 'teacher') {
      throw new AppError('Unauthorized', 401);
    }
    next();
  } catch (error) {
    next(error);
  }
};
