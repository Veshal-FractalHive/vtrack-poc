import { Request, Response, NextFunction } from 'express';
import logger from '../config/logger.js';
import { tryParseJSON } from '../utils/index.js';

export interface CustomError extends Error {
  statusCode?: number;
}

export const errorHandler = (
  err: CustomError,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  logger.error('Error caught:', err);
  logger.error(err);
  const status = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  res.status(status).json({
    success: false,
    message: tryParseJSON(message),
    stack:
      process.env.NODE_ENV === 'local' || process.env.NODE_ENV === 'dev'
        ? err.stack
        : undefined,
  });
};
