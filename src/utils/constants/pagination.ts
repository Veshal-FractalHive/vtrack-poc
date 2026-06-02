export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const DEFAULT_SORT_FIELD = 'createdAt';

export const SORT_ORDER = {
  ASC: 'asc',
  DESC: 'desc',
} as const;

export const PAGINATION_ERRORS = {
  INVALID_PAGE: 'Page must be a number and greater than 0',
  INVALID_LIMIT: 'Limit must be a number and greater than 0',
  INVALID_SORT_ORDER: 'Sort order must be asc or desc',
} as const;

export const PAGINATION_QUERY_PARAMS = {
  PAGE: 'page',
  LIMIT: 'limit',
  SORT_FIELD: 'sortField',
  SORT_ORDER: 'sortOrder',
} as const;
