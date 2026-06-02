import { Request, Response, NextFunction } from 'express';
import logger from '../../config/logger.js';
import { AppError } from '../../utils/AppError.js';

const etherAuth = (req: Request, res: Response, next: NextFunction) => {
  try {
    const apiKey = req.get('x-api-key') || '';
    if (!apiKey || apiKey !== process.env.ETHER_API_KEY) {
      throw new AppError('Unauthorized', 401);
    }
    next();
  } catch (error) {
    logger.error('Error in easyElevateAuth:', error);
    next(error);
  }
};

export default etherAuth;
