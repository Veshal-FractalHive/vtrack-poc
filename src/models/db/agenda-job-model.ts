import mongoose from 'mongoose';

const AgendaJobSchema = new mongoose.Schema(
  {},
  {
    strict: false,
    timestamps: true,
  }
);

// Index for nextRunAt
AgendaJobSchema.index({ nextRunAt: 1 });

// Index for data.school and nextRunAt
AgendaJobSchema.index({ 'data.school': 1, nextRunAt: 1 });

export const AgendaJob = mongoose.model(
  'AgendaJob',
  AgendaJobSchema,
  'agendaJobs'
);
