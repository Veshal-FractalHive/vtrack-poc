import SystemPrompts from '../../../models/db/system-prompts-model.js';
import { AppError } from '../../../utils/AppError.js';
import { UserRef } from '../../../models/db/system-prompts-model.js';

export const getAllSystemPrompts = async () =>
  SystemPrompts.find().sort({ name: 1 }).lean();

export const updateSystemPromptByName = async (
  name: string,
  update: { description?: string; prompt?: string },
  updatedBy?: UserRef
) => {
  const setUpdate: {
    description?: string;
    prompt?: string;
    updated_by?: UserRef;
  } = { ...update };
  if (updatedBy) {
    setUpdate.updated_by = updatedBy;
  }
  const doc = await SystemPrompts.findOneAndUpdate(
    { name },
    { $set: setUpdate },
    { new: true }
  ).lean();

  if (!doc) {
    throw new AppError('System prompt not found', 404);
  }
  return doc;
};
