import { z } from 'zod';
import {
  MessageTemplateType,
  MessageTemplateTypeCategory,
} from '../utils/constants/message-template.js';

export const updateTemplateMessageSchema = z.object({
  content: z.string().min(1),
});

export const updateAllTemplateMessageSchema = z.object({
  school: z.string().min(1, 'School is required'),
  contents: z
    .array(
      z.object({
        type: z.string().min(1),
        contents: z.string().min(1),
      })
    )
    .length(1, { message: 'contents array must have exactly 1 items' }),
});

export const validateCreateTemplateMessageSchema = z.object({
  content: z.array(z.string()).min(1, 'Content is required'),
  messageTemplateType: z.enum(
    MessageTemplateType,
    'Message template type is required'
  ),
  messageTemplateTypeCategory: z.enum(
    MessageTemplateTypeCategory,
    'Message template type category is required'
  ),
  school: z.array(z.string()).min(1, 'School is required'),
});

export const validateMessageTemplatesSchema = z.object({
  messageTemplates: z.enum(MessageTemplateType),
});

export const messageTemplateTypeSchema = z.enum(
  MessageTemplateType,
  'Message template type is required'
);

export const createTemplateMessageSchema = z.object({
  content: z.string().min(1, 'Content is required'),
  type: z.enum(MessageTemplateType, 'Type is required'),
  templateType: z.enum(
    MessageTemplateTypeCategory,
    'Message Template type category is required'
  ),
  school: z.array(z.string()).min(1, 'School is required'),
  isEnabled: z.boolean().default(false),
});
