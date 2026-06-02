import mongoose from 'mongoose';

const questionResponseSchema = new mongoose.Schema(
  {
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: true,
    },
    studentAnswer: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    isCorrect: {
      type: Boolean,
      required: true,
    },
    point: {
      type: Number,
      required: true,
    },
    questionTimeSpent: {
      type: Number,
      required: true,
    },
  },
  {
    _id: false,
    timestamps: false,
  }
);

export default questionResponseSchema;
