import MessageTemplatePrompt, {
  MessageTemplatePromptDocument,
} from '../../../models/db/message-template-prompt-model.js';
import SystemPrompts, {
  SystemPromptsDocument,
} from '../../../models/db/system-prompts-model.js';

export const getAllPrompts = async () => await MessageTemplatePrompt.find();

export const getMessageTemplatePromptByMessageTemplateType = async (
  messageTemplateType: string,
  messageTemplateTypeCategory: string
) =>
  await MessageTemplatePrompt.findOne({
    messageTemplateType,
    messageTemplateTypeCategory,
  });

export const getPromptsByMessageTemplateType = async (
  messageTemplateType: string
) => await MessageTemplatePrompt.find({ messageTemplateType });

export const createPrompt = async (prompt: MessageTemplatePromptDocument) =>
  await MessageTemplatePrompt.create(prompt);

export const createSystemPrompt = async (systemPrompt: SystemPromptsDocument) =>
  await SystemPrompts.create(systemPrompt);

export const findOneAndUpdate = async (
  prompt: MessageTemplatePromptDocument[]
) => await MessageTemplatePrompt.findOneAndUpdate(prompt, { new: true });
