import { z } from 'zod';

export const providerSchema = z.enum(['openai', 'gemini']);

export const teacherModelsQuerySchema = z.object({
  provider: providerSchema.optional(),
});

export const adminModelsQuerySchema = z.object({
  provider: providerSchema.optional(),
  toShow: z.coerce.boolean().optional(),
  isRecommended: z.coerce.boolean().optional(),
});

export const modelNameParamSchema = z.object({
  name: z.string().min(1),
});

export const updateModelFlagsBodySchema = z
  .object({
    toShow: z.coerce.boolean().optional(),
    isRecommended: z.coerce.boolean().optional(),
  })
  .refine(
    body => body.toShow !== undefined || body.isRecommended !== undefined,
    { message: 'Provide at least one of toShow or isRecommended' }
  );
