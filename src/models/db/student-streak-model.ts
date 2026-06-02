import mongoose from 'mongoose';

const studentStreakSchema = new mongoose.Schema(
  {
    studentInfo: {
      etherId: {
        type: String,
        required: true,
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
    streakData: {
      quizData: {
        currentStreakCount: {
          type: Number,
          default: 0,
        },
        currentStreakStartDate: {
          type: Date,
          default: null,
        },
        longestStreakCount: {
          type: Number,
          default: 0,
        },
        longestStreakStartDate: {
          type: Date,
          default: null,
        },
      },
      accuracyData: {
        currentStreakCount: {
          type: Number,
          default: 0,
        },
        currentStreakStartDate: {
          type: Date,
          default: null,
        },
        longestStreakCount: {
          type: Number,
          default: 0,
        },
        longestStreakStartDate: {
          type: Date,
          default: null,
        },
      },
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for school/curriculum/grade/division lookups
studentStreakSchema.index({
  'studentInfo.school': 1,
  'studentInfo.curriculum': 1,
  'studentInfo.grade': 1,
  'studentInfo.division': 1,
});

// Index for etherId lookups (most common)
studentStreakSchema.index(
  {
    'studentInfo.etherId': 1,
  },
  { unique: true }
);

const StudentStreak = mongoose.model('StudentStreak', studentStreakSchema);

export default StudentStreak;
