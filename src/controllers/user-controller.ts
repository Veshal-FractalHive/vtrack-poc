import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/index.js';
import { fetchUserDetailsByEtherId } from '../services/external/user/user-service.js';

export const getUserDetails = asyncHandler(
  async (req: Request, res: Response) => {
    console.log('userDetails');
    const userDetails = await fetchUserDetailsByEtherId(req.params.id);
    console.log(userDetails);
    if (!userDetails) {
      throw new AppError('User not found', 404);
    }
    res.status(200).json({
      success: true,
      message: 'User details fetched successfully!',
      data: userDetails,
    });
  },
  'user-controller.getUserDetails'
);

export const getUserDetailsMiddleware = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const userDetails = await fetchUserDetailsByEtherId(req.params.id);
    if (!userDetails) {
      throw new AppError('User not found', 404);
    }

    req.user = userDetails;
    next();
  },
  'user-controller.getUserDetailsMiddleware'
);
