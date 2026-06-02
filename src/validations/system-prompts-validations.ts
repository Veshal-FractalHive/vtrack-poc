import { z } from 'zod';
import { SystemPromptsType } from '../utils/constants/message-template.js';

export const updateSystemPromptSchema = z
  .object({
    description: z.string().min(1).optional(),
    prompt: z.string().min(1).optional(),
  })
  .refine(data => data.description !== undefined || data.prompt !== undefined, {
    message: 'At least one of description or prompt is required',
  });

export const nameParamSchema = z.object({
  name: z.nativeEnum(SystemPromptsType),
});
