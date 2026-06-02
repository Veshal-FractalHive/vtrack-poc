import { Request, Response, NextFunction } from 'express';
import { fetchUserDetailsByEtherId } from '../../services/external/user/user-service.js';
import { AppError } from '../../utils/AppError.js';

const adminAuth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.get('etherId') || '';
    if (!id) {
      throw new AppError('Ether ID is required', 400);
    }
    const userDetails = await fetchUserDetailsByEtherId(id);
    req.user = userDetails;
    if (userDetails.role !== 'admin') {
      throw new AppError('Unauthorized', 401);
    }
    next();
  } catch (error) {
    next(error);
  }
};

export default adminAuth;
