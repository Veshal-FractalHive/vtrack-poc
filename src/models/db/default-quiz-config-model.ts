import mongoose from 'mongoose';
import userInfoSchema from '../helpers/user-info.js';

const difficultyRatioSchema = new mongoose.Schema(
  {
    easy: { type: Number, required: true },
    medium: { type: Number, required: true },
    hard: { type: Number, required: true },
  },
  { _id: false }
);

const defaultQuizConfigSchema = new mongoose.Schema(
  {
    school: { type: String, required: true },
    curriculum: { type: String, required: true },
    grade: { type: String, required: true },
    division: { type: String, required: true },
    subject: { type: String, required: true },
    userInfo: { type: userInfoSchema, required: true },
    maxQuestions: { type: Number, required: true },
    difficultyBreakup: { type: difficultyRatioSchema, required: true },
  },
  {
    timestamps: true,
  }
);

// Compound index for user queries
defaultQuizConfigSchema.index({
  'userInfo.createdBy': 1,
  grade: 1,
  subject: 1,
});

// Compound index for school-based lookups
// defaultQuizConfigSchema.index({
//   school: 1,
//   curriculum: 1,
//   grade: 1,
//   division: 1,
//   subject: 1,
// });

// Index for unique constraint lookups
defaultQuizConfigSchema.index(
  {
    school: 1,
    curriculum: 1,
    grade: 1,
    division: 1,
    subject: 1,
  },
  { unique: true }
);

const DefaultQuizConfig = mongoose.model(
  'DefaultQuizConfig',
  defaultQuizConfigSchema
);

export default DefaultQuizConfig;
