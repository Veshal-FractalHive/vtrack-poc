import { Request, Response } from 'express';
import { asyncHandler } from '../utils/async-handler.js';
import * as llmModelRegistryService from '../services/db/llm-model-registry/llm-model-registry-service.js';
import * as llmModelsValidation from '../validations/llm-models-validations.js';

export const getModels = asyncHandler(async (req: Request, res: Response) => {
  await llmModelRegistryService.ensureDefaultModelsSeeded();

  const query = llmModelsValidation.teacherModelsQuerySchema.parse(req.query);
  const models = await llmModelRegistryService.listTeacherModels(query);

  res.status(200).json({
    success: true,
    message: 'Models fetched successfully!',
    data: models,
    count: models.length,
  });
}, 'model-controller.getModels');

export const getAdminModels = asyncHandler(
  async (req: Request, res: Response) => {
    await llmModelRegistryService.ensureDefaultModelsSeeded();

    const query = llmModelsValidation.adminModelsQuerySchema.parse(req.query);
    const models = await llmModelRegistryService.listAdminModels(query);

    res.status(200).json({
      success: true,
      message: 'Models fetched successfully!',
      data: models,
      count: models.length,
    });
  },
  'model-controller.getAdminModels'
);

export const updateAdminModelFlags = asyncHandler(
  async (req: Request, res: Response) => {
    const { name } = llmModelsValidation.modelNameParamSchema.parse(req.params);
    const body = llmModelsValidation.updateModelFlagsBodySchema.parse(req.body);

    await llmModelRegistryService.ensureDefaultModelsSeeded();

    const updated = await llmModelRegistryService.updateModelFlags(
      name,
      body,
      req.user
        ? {
            etherId: req.user.etherId,
            name: req.user.name,
            email: req.user.email,
          }
        : undefined
    );

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: 'Model not found',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Model updated successfully!',
      data: updated,
    });
  },
  'model-controller.updateAdminModelFlags'
);
