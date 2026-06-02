import { Schema, model, Document } from 'mongoose';

export const EmailTemplateStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;

export type EmailTemplateStatusType =
  (typeof EmailTemplateStatus)[keyof typeof EmailTemplateStatus];

export interface IEmailTemplate extends Document {
  template_name: string;
  template_key: string;
  subject: string;
  body_html: string;
  placeholders: string[];
  status: EmailTemplateStatusType;
  version: number;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
}

const EmailTemplateSchema = new Schema<IEmailTemplate>(
  {
    template_name: { type: String, required: true },
    template_key: { type: String, required: true, unique: true },
    subject: { type: String, required: true },
    body_html: { type: String, required: true },
    placeholders: {
      type: [String],
      default: [],
      validate: {
        validator: (v: unknown) =>
          Array.isArray(v) && v.every(x => typeof x === 'string'),
        message: 'placeholders must be an array of strings',
      },
    },
    status: {
      type: String,
      enum: Object.values(EmailTemplateStatus),
      default: EmailTemplateStatus.ACTIVE,
    },
    version: { type: Number, default: 1 },
    created_by: { type: String, required: true },
    updated_by: { type: String, required: true },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    collection: 'email_templates',
  }
);

EmailTemplateSchema.index({ template_key: 1, status: 1 });

export const EmailTemplate = model<IEmailTemplate>(
  'EmailTemplate',
  EmailTemplateSchema
);
