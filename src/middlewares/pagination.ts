import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError.js';
import * as PAGINATION_CONSTANTS from '../utils/constants/pagination.js';

export const paginationMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const page =
    parseInt(
      req.query[PAGINATION_CONSTANTS.PAGINATION_QUERY_PARAMS.PAGE] as string
    ) || PAGINATION_CONSTANTS.DEFAULT_PAGE;
  if (isNaN(page) || page < 1) {
    throw new AppError(
      PAGINATION_CONSTANTS.PAGINATION_ERRORS.INVALID_PAGE,
      400
    );
  }
  const limit =
    parseInt(
      req.query[PAGINATION_CONSTANTS.PAGINATION_QUERY_PARAMS.LIMIT] as string
    ) || PAGINATION_CONSTANTS.DEFAULT_LIMIT;
  if (isNaN(limit) || limit < 1) {
    throw new AppError(
      PAGINATION_CONSTANTS.PAGINATION_ERRORS.INVALID_LIMIT,
      400
    );
  }

  const sortField =
    (req.query[
      PAGINATION_CONSTANTS.PAGINATION_QUERY_PARAMS.SORT_FIELD
    ] as string) || PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD;

  const sortOrder =
    (req.query[
      PAGINATION_CONSTANTS.PAGINATION_QUERY_PARAMS.SORT_ORDER
    ] as string) || PAGINATION_CONSTANTS.SORT_ORDER.DESC;

  if (
    sortOrder !== PAGINATION_CONSTANTS.SORT_ORDER.ASC &&
    sortOrder !== PAGINATION_CONSTANTS.SORT_ORDER.DESC
  ) {
    throw new AppError(
      PAGINATION_CONSTANTS.PAGINATION_ERRORS.INVALID_SORT_ORDER,
      400
    );
  }

  const skip = (page - 1) * limit;

  req.pagination = { page, limit, skip, sortField, sortOrder };

  next();
};
