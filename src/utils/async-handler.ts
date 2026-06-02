import { Request, Response, NextFunction } from 'express';
import logger from '../config/logger.js';

/**
 * Safely extracts error information without circular references
 */
const extractErrorInfo = (
  error: unknown
): {
  message: string;
  name?: string;
  stack?: string;
  statusCode?: number;
} => {
  if (error instanceof Error) {
    return {
      message: error.message,
      name: error.name,
      stack: error.stack,
      statusCode: (error as { statusCode?: number }).statusCode,
    };
  }
  return {
    message: String(error),
  };
};

/**
 * Higher-order function wrapper for async Express route handlers.
 * Automatically catches errors and passes them to the error handling middleware.
 *
 * @param fn - Async Express route handler function
 * @param context - Optional context string for error logging (e.g., 'user-controller.getUserDetails')
 * @returns Wrapped Express middleware function
 *
 * @example
 * ```typescript
 * export const getUserDetails = asyncHandler(
 *   async (req, res, next) => {
 *     const userDetails = await fetchUserDetailsByEtherId(req.params.id);
 *     res.status(200).json({ success: true, data: userDetails });
 *   },
 *   'user-controller.getUserDetails'
 * );
 * ```
 */
export const asyncHandler = (
  fn: (
    req: Request,
    res: Response,
    next: NextFunction
  ) => Promise<void | Response>,
  context?: string
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch((error: unknown) => {
      const errorInfo = extractErrorInfo(error);
      const logContext = context || req.route?.path || 'unknown route';

      // Log error safely with extracted information
      const errorDetails = {
        context: logContext,
        message: errorInfo.message,
        name: errorInfo.name,
        statusCode: errorInfo.statusCode,
        stack: errorInfo.stack,
      };

      logger.error(
        `Error in ${logContext}: ${errorInfo.message}`,
        errorDetails
      );
      next(error);
    });
  };
};
