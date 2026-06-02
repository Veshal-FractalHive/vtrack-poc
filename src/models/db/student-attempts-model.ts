import mongoose from 'mongoose';
import questionResponseSchema from './question-response.js';
import { STUDENT_ATTEMPT_STATUS } from '../../utils/constants/question.js';

const studentAttemptSchema = new mongoose.Schema(
  {
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: true,
      index: true,
    },
    studentInfo: {
      etherId: {
        type: String,
        required: true,
        index: true,
      },
      name: {
        type: String,
        required: true,
      },
      email: {
        type: String,
        required: true,
      },
      school: {
        type: String,
        required: true,
      },
      curriculum: {
        type: String,
        required: true,
      },
      grade: {
        type: String,
        required: true,
      },
      division: {
        type: String,
        required: true,
      },
    },
    attemptNumber: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(STUDENT_ATTEMPT_STATUS),
      default: STUDENT_ATTEMPT_STATUS.NOT_STARTED,
      index: true,
    },
    timing: {
      startTime: {
        type: Date,
        default: Date.now,
      },
      endTime: {
        type: Date,
        default: null,
      },
      totalTimeSpent: {
        type: Number, // in seconds
        default: 0,
      },
    },
    responses: [questionResponseSchema],
    scoring: {
      totalQuestions: {
        type: Number,
        required: true,
      },
      answeredQuestions: {
        type: Number,
        default: 0,
      },
      correctAnswers: {
        type: Number,
        default: 0,
      },
      incorrectAnswers: {
        type: Number,
        default: 0,
      },
      totalPoints: {
        type: Number,
        default: 0,
      },
      maxPoints: {
        type: Number,
        required: true,
      },
    },
    metadata: {
      submittedAt: {
        type: Date,
        default: null,
      },
    },
    /** Adaptive state for Practice Mode pool-level progression. */
    adaptiveState: {
      currentPoolLevel: {
        type: Number,
        enum: [1, 2, 3],
        default: 1,
      },
      setSize: {
        type: Number,
        default: 10,
      },
      setAssignmentsVersion: {
        type: Number,
        default: 1,
      },
      setAssignments: {
        type: mongoose.Schema.Types.Mixed,
        default: {
          1: [],
          2: [],
          3: [],
        },
      },
      passThreshold: {
        type: Number,
        default: 7,
      },
      maxSetsPerPool: {
        type: Number,
        default: 6,
      },
      questionsSeen: {
        type: Number,
        default: 0,
      },
      pool1EasyIndex: {
        type: Number,
        default: 0,
      },
      pool1MediumIndex: {
        type: Number,
        default: 0,
      },
      pool1HardIndex: {
        type: Number,
        default: 0,
      },
      pool2EasyIndex: {
        type: Number,
        default: 0,
      },
      pool2MediumIndex: {
        type: Number,
        default: 0,
      },
      pool2HardIndex: {
        type: Number,
        default: 0,
      },
      pool3EasyIndex: {
        type: Number,
        default: 0,
      },
      pool3MediumIndex: {
        type: Number,
        default: 0,
      },
      pool3HardIndex: {
        type: Number,
        default: 0,
      },
      pool1SetsServed: {
        type: Number,
        default: 0,
      },
      pool2SetsServed: {
        type: Number,
        default: 0,
      },
      pool3SetsServed: {
        type: Number,
        default: 0,
      },
      lastSetScore: {
        type: Number,
        default: null,
      },
      lastSetPassed: {
        type: Boolean,
        default: null,
      },
      masteryAchieved: {
        type: Boolean,
        default: false,
      },
    },
  },
  {
    timestamps: true,
  }
);

studentAttemptSchema.index({ quizId: 1, 'studentInfo.etherId': 1 });
studentAttemptSchema.index({ 'studentInfo.etherId': 1, status: 1 });
studentAttemptSchema.index({ quizId: 1, status: 1 });

// Index for student performance queries by school/curriculum/grade/division
studentAttemptSchema.index({
  'studentInfo.school': 1,
  'studentInfo.curriculum': 1,
  'studentInfo.grade': 1,
  'studentInfo.division': 1,
  status: 1,
});

// Index for name-based searches
studentAttemptSchema.index({
  'studentInfo.name': 'text',
}); // Text index for regex searches

// Index for completed attempts with date range
studentAttemptSchema.index({
  status: 1,
  'metadata.submittedAt': 1,
});

// Compound index for quiz + student + status (most common lookup)
studentAttemptSchema.index({
  quizId: 1,
  'studentInfo.etherId': 1,
  status: 1,
});

const StudentAttempt = mongoose.model('StudentAttempt', studentAttemptSchema);

export default StudentAttempt;
