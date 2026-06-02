import mongoose from 'mongoose';
import { SystemPromptsType } from '../../utils/constants/message-template.js';

const userRefSchema = new mongoose.Schema(
  {
    etherId: { type: String },
    name: { type: String },
    email: { type: String },
  },
  { _id: false }
);

const systemPromptsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      enum: SystemPromptsType,
    },
    description: {
      type: String,
      required: true,
    },
    prompt: {
      type: String,
      required: true,
    },
    created_at: { type: Date },
    updated_at: { type: Date },
    created_by: userRefSchema,
    updated_by: userRefSchema,
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

export type UserRef = {
  etherId?: string;
  name?: string;
  email?: string;
};

export type SystemPromptsDocument = mongoose.Document & {
  name: string;
  description: string;
  prompt: string;
  created_at?: Date;
  updated_at?: Date;
  created_by?: UserRef;
  updated_by?: UserRef;
};

export default mongoose.model('SystemPrompts', systemPromptsSchema);
