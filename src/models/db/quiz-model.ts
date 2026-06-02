import mongoose from 'mongoose';
import userInfoSchema from '../helpers/user-info.js';
import accademicYearSchema from '../helpers/academic-year.js';
import { QUIZ_MODE, QUIZ_STATUS } from '../../utils/constants/quiz.js';
import { LLM_MODELS } from '../../utils/constants/model.js';

const quizSchema = new mongoose.Schema(
  {
    mode: {
      type: String,
      required: true,
      enum: Object.values(QUIZ_MODE),
    },
    referenceQuizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      default: null,
    },
    details: {
      topic: { type: String, required: true },
      title: { type: String, required: true },
      duration: { type: Number, required: true },
    },
    settings: {
      questionCount: { type: String, required: true },
      difficultyPercentage: {
        easy: { type: Number, required: true },
        medium: { type: Number, required: true },
        hard: { type: Number, required: true },
      },
    },
    scheduleSettings: {
      startDate: { type: Date },
      endDate: { type: Date },
      allowRetake: { type: Boolean, default: false },
      isPublished: { type: Boolean, default: false },
    },
    metaData: {
      school: { type: String, required: true },
      curriculum: { type: String, required: true },
      grade: { type: String, required: true },
      division: { type: [String], required: true },
      subject: { type: String, required: true },
    },
    materials: {
      chapters: { type: [mongoose.Schema.Types.ObjectId], required: true },
      lessonPlans: { type: [mongoose.Schema.Types.ObjectId], required: true },
      resources: { type: [String], required: true },
    },
    model: {
      type: String,
      required: true,
      enum: [...LLM_MODELS],
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(QUIZ_STATUS),
      default: QUIZ_STATUS.PENDING,
    },
    feedback: {
      type: String,
      default: null,
    },
    summary: {
      type: String,
      default: null,
    },
    userInfo: { type: userInfoSchema, required: true },
    academicYear: { type: accademicYearSchema, required: true },
  },
  {
    timestamps: true,
  }
);

// Compound index for most common query pattern (school, curriculum, grade, division)
quizSchema.index({
  'metaData.school': 1,
  'metaData.curriculum': 1,
  'metaData.grade': 1,
  'metaData.division': 1,
});

// Compound index for student queries with academic year
quizSchema.index({
  'metaData.school': 1,
  'metaData.curriculum': 1,
  'metaData.grade': 1,
  'metaData.division': 1,
  'academicYear.from': 1,
  'academicYear.to': 1,
  status: 1,
  'scheduleSettings.isPublished': 1,
});

// Index for status and published queries
quizSchema.index({
  status: 1,
  'scheduleSettings.isPublished': 1,
});

// Index for date range queries on schedule settings
quizSchema.index({
  'scheduleSettings.startDate': 1,
  'scheduleSettings.endDate': 1,
});

// Compound index for teacher dashboard queries
quizSchema.index({
  'userInfo.createdBy': 1,
  'metaData.subject': 1,
});

// Index for mode filtering
quizSchema.index({ mode: 1 });

// Compound index for subject-based queries
quizSchema.index({
  'metaData.school': 1,
  'metaData.curriculum': 1,
  'metaData.grade': 1,
  'metaData.division': 1,
  'metaData.subject': 1,
});

// Index for expired quiz queries (streak service)
quizSchema.index({
  'scheduleSettings.isPublished': 1,
  status: 1,
  'scheduleSettings.endDate': 1,
});

const Quiz = mongoose.model('Quiz', quizSchema);

export default Quiz;
