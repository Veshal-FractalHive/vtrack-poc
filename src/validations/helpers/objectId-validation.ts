import { Types } from 'mongoose';
import { AppError } from '../../utils/AppError.js';

export const validateObjectId = (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid ObjectId', 400);
  }
};
