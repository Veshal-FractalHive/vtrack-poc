import { Request, Response } from 'express';
import { generateTextContentUsingAi } from '../services/external/generative-service.js';
import * as messageTemplatePromptService from '../services/db/message-templates-prompts/message-templates-prompt-service.js';
import * as messageTemplateService from '../services/db/message-templates/message-template-service.js';
import * as messageTemplateValidation from '../validations/message-template-validation.js';
import { validateObjectId } from '../validations/helpers/objectId-validation.js';
import { PaginationInfo } from '../types/express.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getAllTemplateMessage = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateType } = req.params;
    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;
    let validatedMessageTemplateType: string | undefined;

    if (messageTemplateType && messageTemplateType !== 'all') {
      validatedMessageTemplateType =
        messageTemplateValidation.messageTemplateTypeSchema.parse(
          messageTemplateType
        );
    }

    const message = await messageTemplateService.getAllTemplateMessage(
      validatedMessageTemplateType,
      page,
      limit,
      sortOrder,
      sortField
    );

    res.status(200).json({
      success: true,
      message: `template message fetched successfully!`,
      data: message,
    });
  },
  'message-template-controller.getAllTemplateMessage'
);

export const getAllTemplateMessageByCategory = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateType, messageTemplateTypeCategory } = req.params;
    const message =
      await messageTemplateService.getAllTemplateMessageByCategory(
        messageTemplateType,
        messageTemplateTypeCategory
      );
    res.status(200).json({
      success: true,
      message: `template message fetched successfully!`,
      data: message,
    });
  },
  'message-template-controller.getAllTemplateMessageByCategory'
);

export const getTemplateMessageBySchool = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateTypeCategory, messageTemplateType } = req.query;

    const message =
      await messageTemplateService.getMessageTemplateContentBySchool(
        messageTemplateType as string,
        messageTemplateTypeCategory as string,
        req.user.school
      );

    res.status(200).json({
      success: true,
      message: 'Message template content fetched successfully!',
      data: message,
    });
  },
  'message-template-controller.getTemplateMessageBySchool'
);

export const createTemplateMessages = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateType } = req.params;
    const userSchool = req.user?.school;
    const normalizedSchool = Array.isArray(userSchool)
      ? userSchool
      : userSchool
        ? [userSchool]
        : [];

    const data = {
      ...req.body,
      school: normalizedSchool,
      messageTemplateType,
    };

    const validatedData =
      messageTemplateValidation.validateCreateTemplateMessageSchema.parse(data);

    const documentsToCreate = [];

    for (const content of validatedData.content) {
      documentsToCreate.push({
        content,
        messageTemplateType: validatedData.messageTemplateType,
        messageTemplateTypeCategory: validatedData.messageTemplateTypeCategory,
        school: validatedData.school,
      });
    }

    const createdMessages = [];
    for (let i = 0; i < documentsToCreate.length; i++) {
      if (i > 0) {
        // Add 1ms delay between each creation (except the first one)
        await new Promise(resolve => setTimeout(resolve, 1));
      }
      const createdMessage = await messageTemplateService.createMessageTemplate(
        documentsToCreate[i]
      );
      createdMessages.push(createdMessage);
    }

    res.status(200).json({
      success: true,
      message: `${createdMessages.length} template message(s) created successfully!`,
      data: createdMessages,
    });
  },
  'message-template-controller.createTemplateMessages'
);

export const generateTemplateMessage = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateType, messageTemplateTypeCategory } = req.params;
    const prompt =
      await messageTemplatePromptService.getMessageTemplatePromptByMessageTemplateType(
        messageTemplateType,
        messageTemplateTypeCategory
      );
    if (!prompt) {
      return res
        .status(404)
        .json({ success: false, message: 'Prompt not found', data: null });
    }

    const message = await generateTextContentUsingAi(prompt?.prompt);

    res.status(200).json({
      success: true,
      message: `${messageTemplateType} message generated successfully!`,
      data: message,
    });
  },
  'message-template-controller.generateTemplateMessage'
);

export const updateTemplateMessageStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateId } = req.params;
    validateObjectId(messageTemplateId);
    const messageTemplateStatus = req.body.status;
    const messageTemplate =
      await messageTemplateService.updateTemplateMessageStatus(
        messageTemplateId,
        messageTemplateStatus
      );
    res.status(200).json({
      success: true,
      message: 'Template message status updated successfully!',
      data: messageTemplate,
    });
  },
  'message-template-controller.updateTemplateMessageStatus'
);

export const deleteTemplateMessage = asyncHandler(
  async (req: Request, res: Response) => {
    const { templateId } = req.params;
    validateObjectId(templateId);
    await messageTemplateService.deleteTemplateMessageForTemplateTypeByTemplateId(
      templateId
    );
    res.status(200).json({
      success: true,
      message: 'Template message deleted successfully!',
    });
  },
  'message-template-controller.deleteTemplateMessage'
);

export const deactivateTemplateMessage = asyncHandler(
  async (req: Request, res: Response) => {
    const { messageTemplateId } = req.params;
    validateObjectId(messageTemplateId);
    await messageTemplateService.deactivateTemplateMessage(messageTemplateId);
    res.status(200).json({
      success: true,
      message: 'Template message deactivated successfully!',
    });
  },
  'message-template-controller.deactivateTemplateMessage'
);
