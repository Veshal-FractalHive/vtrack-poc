import DefaultQuizConfig from '../../../models/db/default-quiz-config-model.js';
import * as defaultQuizConfigTypes from '../../../types/default-quiz-config-types.js';
import logger from '../../../config/logger.js';
import { User } from '../../../types/user-types.js';
import { isBreakUpValid } from '../../../validations/default-quiz-validations.js';
import { AppError } from '../../../utils/AppError.js';
import * as PAGINATION_CONSTANTS from '../../../utils/constants/pagination.js';

export const getDefaultQuizConfigByFilter = async (
  filter: defaultQuizConfigTypes.DefaultQuizConfigFilter
) => await DefaultQuizConfig.findOne(filter);

export const getDefaultQuizConfigById = async (id: string) =>
  await DefaultQuizConfig.findById(id);

export const getAllDefaultQuizByUserId = async (
  userId: string,
  grade: string = '',
  subject: string = '',
  curriculum: string = '',
  page: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limit: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC
) => {
  try {
    const skip = (page - 1) * limit;
    const sortDirection = sortOrder === 'asc' ? 1 : -1;

    const query: Record<string, any> = {
      'userInfo.createdBy': userId,
    };

    if (grade) {
      query['grade'] = grade;
    }
    if (subject) {
      query['subject'] = subject;
    }
    if (curriculum) {
      query['curriculum'] = curriculum;
    }

    const totalCount = await DefaultQuizConfig.countDocuments(query);

    const defaultQuizConfigs = await DefaultQuizConfig.find(query)
      .skip(skip)
      .limit(limit)
      .sort({ [sortField]: sortDirection });

    return {
      defaultQuizConfigs,
      currentPage: page,
      totalPages: Math.ceil(totalCount / limit),
      totalCount,
      limit,
    };
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        `Error in defaultQuizConfig-service.getAllDefaultQuizBySchool: ${error.message}`
      );
      throw error;
    }
  }
};

export const createDefaultQuizConfig = async (
  defaultQuizConfigData: defaultQuizConfigTypes.CreateDefaultQuizConfig,
  user: User
) => {
  try {
    const filter: defaultQuizConfigTypes.DefaultQuizConfigFilter =
      defaultQuizConfigData;

    const existingDefaultQuizConfig: defaultQuizConfigTypes.DefaultQuizConfig | null =
      await DefaultQuizConfig.findOne(filter);

    if (existingDefaultQuizConfig) {
      throw new AppError('Default quiz config already exists!', 400);
    }

    isBreakUpValid(defaultQuizConfigData.difficultyBreakup);

    const defaultQuizConfig = await DefaultQuizConfig.create({
      ...defaultQuizConfigData,
      userInfo: {
        name: user.name,
        email: user.email,
        createdBy: user.etherId,
        updatedBy: user.etherId,
      },
    });
    return defaultQuizConfig;
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        `Error in defaultQuizConfig-service.createDefaultQuizConfig: ${error.message}`
      );
      throw error;
    }
  }
};

export const updateDefaultQuizConfigById = async (
  id: string,
  defaultQuizConfigData: defaultQuizConfigTypes.UpdateDefaultQuizConfig
) => {
  try {
    isBreakUpValid(defaultQuizConfigData.difficultyBreakup);
    const defaultQuizConfig = (await DefaultQuizConfig.findByIdAndUpdate(
      id,
      defaultQuizConfigData
    )) as defaultQuizConfigTypes.DefaultQuizConfig | null;
    return defaultQuizConfig;
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        `Error in defaultQuizConfig-service.updateDefaultQuizConfigById: ${error.message}`
      );
      throw error;
    }
  }
};

export const deleteDefaultQuizConfigById = async (id: string) =>
  await DefaultQuizConfig.findByIdAndDelete(id);
