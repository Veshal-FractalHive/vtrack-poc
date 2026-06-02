import { Request, Response } from 'express';
import { validateObjectId } from '../validations/helpers/objectId-validation.js';
import * as DefaultQuizConfig from '../validations/default-quiz-validations.js';
import * as defaultQuizConfigService from '../services/db/default-config/default-quiz-config-service.js';
import * as defaultQuizConfigTypes from '../types/default-quiz-config-types.js';
import { User } from '../types/user-types.js';
import { AppError } from '../utils/AppError.js';
import { PaginationInfo } from '../types/express.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getDefaultQuizConfig = asyncHandler(
  async (req: Request, res: Response) => {
    const filter = DefaultQuizConfig.getDefaultQuizConfigSchema.parse(
      req.query
    );
    const defaultQuizConfig =
      await defaultQuizConfigService.getDefaultQuizConfigByFilter(filter);

    res.status(200).json({
      success: true,
      message: 'Default quiz config fetched successfully!',
      data: defaultQuizConfig,
    });
  },
  'default-quiz-config-controller.getDefaultQuizConfig'
);

export const getDefaultQuizConfigById = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    validateObjectId(id);

    const defaultQuizConfig =
      await defaultQuizConfigService.getDefaultQuizConfigById(id);

    res.status(200).json({
      success: true,
      message: 'Default quiz config fetched successfully!',
      data: defaultQuizConfig,
    });
  },
  'default-quiz-config-controller.getDefaultQuizConfigById'
);

export const getAllDefaultQuizConfigs = asyncHandler(
  async (req: Request, res: Response) => {
    const etherId = req.user?.etherId;
    if (!etherId) {
      throw new AppError('Ether ID is required', 400);
    }

    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;
    const subject = (req.query.subject as string) || '';
    const grade = (req.query.grade as string) || '';
    const curriculum = (req.query.curriculum as string) || '';

    const defaultQuizConfigs =
      await defaultQuizConfigService.getAllDefaultQuizByUserId(
        etherId,
        grade,
        subject,
        curriculum,
        page,
        limit,
        sortField,
        sortOrder
      );

    res.status(200).json({
      success: true,
      message: 'Default quiz configs fetched by school successfully!',
      data: defaultQuizConfigs,
    });
  },
  'default-quiz-config-controller.getAllDefaultQuizConfigs'
);

export const createDefaultQuizConfig = asyncHandler(
  async (req: Request, res: Response) => {
    const user: User = req.user;

    const defaultQuizConfigData =
      DefaultQuizConfig.createDefaultQuizConfigSchema.parse(
        req.body
      ) as defaultQuizConfigTypes.CreateDefaultQuizConfig;

    const defaultQuizConfig =
      await defaultQuizConfigService.createDefaultQuizConfig(
        defaultQuizConfigData,
        user
      );

    res.status(201).json({
      success: true,
      message: 'Default quiz config created successfully!',
      data: defaultQuizConfig,
    });
  },
  'default-quiz-config-controller.createDefaultQuizConfig'
);

export const updateDefaultQuizConfigById = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    validateObjectId(id);

    const defaultQuizConfigData =
      DefaultQuizConfig.updateDefaultQuizConfigSchema.parse(
        req.body
      ) as defaultQuizConfigTypes.UpdateDefaultQuizConfig;

    const defaultQuizConfig =
      await defaultQuizConfigService.updateDefaultQuizConfigById(
        id,
        defaultQuizConfigData
      );

    res.status(200).json({
      success: true,
      message: 'Default quiz config updated successfully!',
      data: defaultQuizConfig,
    });
  },
  'default-quiz-config-controller.updateDefaultQuizConfigById'
);

export const deleteDefaultQuizConfigById = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    validateObjectId(id);

    await defaultQuizConfigService.deleteDefaultQuizConfigById(id);

    res.status(200).json({
      success: true,
      message: 'Default quiz config deleted successfully!',
    });
  },
  'default-quiz-config-controller.deleteDefaultQuizConfigById'
);
