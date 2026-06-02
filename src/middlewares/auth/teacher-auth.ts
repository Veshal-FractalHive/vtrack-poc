import { Request, Response, NextFunction } from 'express';
import logger from '../../config/logger.js';
import { fetchUserDetailsByEtherId } from '../../services/external/user/user-service.js';
import { AppError } from '../../utils/AppError.js';

const teacherAuth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userDetails = await fetchUserDetailsByEtherId(
      req.get('etherId') || req.get('etherid') || ''
    );
    req.user = userDetails;
    if (userDetails.role !== 'teacher') {
      throw new AppError('Unauthorized', 401);
    }
    next();
  } catch (error) {
    logger.error(`Error in teacherAuth: ${error}`);
    next(error);
  }
};

export const classTeacherAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userDetails = await fetchUserDetailsByEtherId(
      req.get('etherId') || req.get('etherid') || ''
    );
    req.user = userDetails;
    // console.log(userDetails.role !== 'teacher' || !userDetails.isClassTeacher, '---1-->',userDetails.role !== 'teacher' ,!userDetails.isClassTeacher);
    if (userDetails.role !== 'teacher') {
      throw new AppError('Unauthorized', 401);
    }
    next();
  } catch (error) {
    logger.error(`Error in classTeacherAuth: ${error}`);
    next(error);
  }
};
export default teacherAuth;
