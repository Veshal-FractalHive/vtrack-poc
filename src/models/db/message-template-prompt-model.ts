import mongoose from 'mongoose';
import {
  MessageTemplateType,
  MessageTemplateTypeCategory,
} from '../../utils/constants/message-template.js';

const messageTemplatePrompt = new mongoose.Schema(
  {
    messageTemplateType: {
      type: String,
      required: true,
      enum: MessageTemplateType,
    },
    messageTemplateTypeCategory: {
      type: String,
      required: true,
      enum: MessageTemplateTypeCategory,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    prompt: {
      type: String,
      required: true,
    },
    examples: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);
export type MessageTemplatePromptDocument = mongoose.Document & {
  messageTemplateType: MessageTemplateType;
  messageTemplateTypeCategory: MessageTemplateTypeCategory;
  title: string;
  prompt: string;
  examples: string[];
  isActive?: boolean;
};

// Compound index for type and category lookups
messageTemplatePrompt.index({
  messageTemplateType: 1,
  messageTemplateTypeCategory: 1,
});

// Index for active filtering
messageTemplatePrompt.index({
  isActive: 1,
  messageTemplateType: 1,
});

export default mongoose.model('MessageTemplatePrompt', messageTemplatePrompt);
