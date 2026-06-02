import { Request, Response } from 'express';
import * as systemPromptsService from '../services/db/system-prompts/system-prompts-service.js';
import * as systemPromptsValidation from '../validations/system-prompts-validations.js';
import { asyncHandler } from '../utils/async-handler.js';

export const listSystemPrompts = asyncHandler(
  async (req: Request, res: Response) => {
    const prompts = await systemPromptsService.getAllSystemPrompts();
    res.status(200).json({
      success: true,
      message: 'System prompts fetched successfully!',
      data: prompts,
    });
  },
  'system-prompts-controller.listSystemPrompts'
);

export const updateSystemPrompt = asyncHandler(
  async (req: Request, res: Response) => {
    const { name } = systemPromptsValidation.nameParamSchema.parse(req.params);
    const body = systemPromptsValidation.updateSystemPromptSchema.parse(
      req.body
    );
    const updatedBy = req.user
      ? {
          etherId: req.user.etherId,
          name: req.user.name,
          email: req.user.email,
        }
      : undefined;
    const updatedPrompt = await systemPromptsService.updateSystemPromptByName(
      name,
      body,
      updatedBy
    );
    res.status(200).json({
      success: true,
      message: 'System prompt updated successfully!',
      data: updatedPrompt,
    });
  },
  'system-prompts-controller.updateSystemPrompt'
);
