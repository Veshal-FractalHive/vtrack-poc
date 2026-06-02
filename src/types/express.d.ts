import { User } from './user-types.js';

export interface PaginationInfo {
  page: number;
  limit: number;
  skip: number;
  sortField: string;
  sortOrder: 'asc' | 'desc';
}

declare global {
  namespace Express {
    interface Request {
      user: User;
      pagination?: PaginationInfo;
    }
  }
}
