import { Schema, model, Document } from 'mongoose';
import {
  MessageTemplateTypeCategory,
  MessageTemplateType,
} from '../../utils/constants/message-template.js';

export interface IMessageTemplate extends Document {
  content: string;
  messageTemplateType: string;
  messageTemplateTypeCategory: string;
  school: string[];
  isEnabled: boolean;
  isActive: boolean;
}

const MessageTemplateSchema = new Schema<IMessageTemplate>(
  {
    content: {
      type: String,
      required: true,
    },
    messageTemplateType: {
      type: String,
      enum: Object.values(MessageTemplateType),
      required: true,
    },
    messageTemplateTypeCategory: {
      type: String,
      enum: Object.values(MessageTemplateTypeCategory),
      required: true,
    },
    school: {
      type: [String],
      required: true,
    },
    isEnabled: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for type and category queries
MessageTemplateSchema.index({
  messageTemplateType: 1,
  messageTemplateTypeCategory: 1,
});

// Index for active/enabled filtering
MessageTemplateSchema.index({
  isActive: 1,
  isEnabled: 1,
});

// Index for school array queries
MessageTemplateSchema.index({
  school: 1,
  messageTemplateType: 1,
  messageTemplateTypeCategory: 1,
  isActive: 1,
  isEnabled: 1,
});

export const MessageTemplate = model<IMessageTemplate>(
  'MessageTemplate',
  MessageTemplateSchema
);
