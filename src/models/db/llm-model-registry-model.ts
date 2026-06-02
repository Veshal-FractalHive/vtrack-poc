import mongoose, { Document, Schema } from 'mongoose';
import { LLMProvider } from '../../services/external/llm/model.js';

export type LlmProviderString = `${LLMProvider}`;

const userRefSchema = new mongoose.Schema(
  {
    etherId: { type: String },
    name: { type: String },
    email: { type: String },
  },
  { _id: false }
);

const llmModelRegistrySchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    provider: {
      type: String,
      required: true,
      enum: Object.values(LLMProvider),
      index: true,
    },
    toShow: {
      type: Boolean,
      default: true,
      index: true,
    },
    isRecommended: {
      type: Boolean,
      default: false,
      index: true,
    },
    updated_by: {
      type: userRefSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

// Teacher list query: toShow true + optional provider filter + stable ordering.
llmModelRegistrySchema.index({
  provider: 1,
  toShow: 1,
  isRecommended: -1,
  name: 1,
});

export type LlmModelRegistryDocument = Document & {
  name: string;
  provider: LlmProviderString;
  toShow: boolean;
  isRecommended: boolean;
  updated_by?: {
    etherId?: string;
    name?: string;
    email?: string;
  };
};

const LlmModelRegistry = mongoose.model(
  'LlmModelRegistry',
  llmModelRegistrySchema
);

export default LlmModelRegistry;
