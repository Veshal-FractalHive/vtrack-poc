import mongoose from 'mongoose';
import userInfoSchema from '../helpers/user-info.js';
import {
  DIFFICULTY_LEVELS,
  QUESTION_TYPES,
} from '../../utils/constants/question.js';
import { QuestionDocument } from '../../modules/question-generation/types.js';

// Subdocuments for match_the_following: no _id (frontend uses id only for matching)
const matchTheFollowingItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    text: { type: String, required: true },
  },
  { _id: false }
);

const questionsSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: QUESTION_TYPES,
    },
    difficultyLevel: {
      type: String,
      required: true,
      enum: Object.values(DIFFICULTY_LEVELS),
      default: DIFFICULTY_LEVELS.MEDIUM,
    },
    poolLevel: {
      type: Number,
      enum: [1, 2, 3],
      default: null,
      index: true,
    },
    bloomsTaxonomy: {
      type: [String],
      default: [],
    },
    questionObject: {
      question: {
        type: String,
        required: function (this: QuestionDocument) {
          // For fill_in_the_blanks and match_the_following we store title/instructions and pairs instead
          return (
            this.type !== QUESTION_TYPES.FILL_IN_THE_BLANKS &&
            this.type !== QUESTION_TYPES.MATCH_THE_FOLLOWING
          );
        },
        trim: true,
      },
      title: {
        type: String,
      },
      instructions: {
        type: String,
      },
      sentence: [
        {
          type: String,
        },
      ],
      blanks: [
        {
          id: {
            type: String,
          },
          correctWord: {
            type: String,
          },
        },
      ],
      leftColumn: [matchTheFollowingItemSchema],
      rightColumn: [matchTheFollowingItemSchema],
      options: {
        type: [String],
        validate: {
          validator: function (this: QuestionDocument, v: string[]) {
            const questionType = this.type;
            if (questionType?.includes('mcq')) {
              return v && v.length >= 2;
            }
            return true;
          },
          message: 'Question must have at least 2 options',
        },
      },
      image: {
        type: String,
        default: null,
      },
      minimum: {
        type: Number,
        validate: {
          validator: function (this: QuestionDocument, v: number) {
            const questionType = this.type;
            // Only required for slider questions
            if (
              questionType === QUESTION_TYPES.SLIDER ||
              questionType === QUESTION_TYPES.IMAGE_BASED_SLIDER
            ) {
              return v !== undefined && v !== null;
            }
            return true;
          },
          message: 'Minimum value is required for slider questions',
        },
      },
      maximum: {
        type: Number,
        validate: {
          validator: function (this: QuestionDocument, v: number) {
            const questionType = this.type;
            const minimum = this.questionObject?.minimum;

            // Only required for slider questions
            if (
              questionType === QUESTION_TYPES.SLIDER ||
              questionType === QUESTION_TYPES.IMAGE_BASED_SLIDER
            ) {
              return (
                v !== undefined &&
                v !== null &&
                (minimum === undefined || v > minimum)
              );
            }
            return true;
          },
          message:
            'Maximum value is required for slider questions and must be greater than minimum',
        },
      },
      answer: {
        type: mongoose.Schema.Types.Mixed, // Can be String or Array of Strings
        required: function (this: QuestionDocument) {
          // fill_in_the_blanks and match_the_following store answers in blanks/correctPairs, not in a single field
          return (
            this.type !== QUESTION_TYPES.FILL_IN_THE_BLANKS &&
            this.type !== QUESTION_TYPES.MATCH_THE_FOLLOWING
          );
        },
        validate: {
          validator: function (
            this: QuestionDocument,
            v: string | string[] | boolean
          ) {
            const options = this.questionObject?.options || [];
            const questionType = this.type;
            const minimum = this.questionObject?.minimum;
            const maximum = this.questionObject?.maximum;

            if (questionType === QUESTION_TYPES.FILL_IN_THE_BLANKS) {
              // No constraints here; correctness is enforced via sentence/blanks/options
              return true;
            }
            if (questionType === QUESTION_TYPES.MATCH_THE_FOLLOWING) {
              // No single answer field; correctness is enforced via correctPairs
              return true;
            }

            if (
              questionType === QUESTION_TYPES.MCQ_SINGLE_SELECT ||
              questionType === QUESTION_TYPES.IMAGE_BASED_MCQ_SINGLE_SELECT
            ) {
              return typeof v === 'string' && options.includes(v);
            }
            if (
              questionType === QUESTION_TYPES.MCQ_MULTIPLE_SELECT ||
              questionType === QUESTION_TYPES.IMAGE_BASED_MCQ_MULTIPLE_SELECT
            ) {
              return (
                Array.isArray(v) &&
                v.length > 0 &&
                v.every((ans: string) => options.includes(ans))
              );
            }
            if (
              questionType === QUESTION_TYPES.SLIDER ||
              questionType === QUESTION_TYPES.IMAGE_BASED_SLIDER
            ) {
              // Slider answer must be a number within the min-max range
              const numAnswer = typeof v === 'string' ? parseFloat(v) : v;
              return (
                typeof numAnswer === 'number' &&
                !isNaN(numAnswer) &&
                minimum !== undefined &&
                maximum !== undefined &&
                numAnswer >= minimum &&
                numAnswer <= maximum
              );
            }
            if (questionType === QUESTION_TYPES.TRUE_OR_FALSE) {
              return v === true || v === false || v === 'true' || v === 'false';
            }
            return false;
          },
          message: 'Answer must be valid for the question type',
        },
      },
      explanation: {
        type: String,
        default: null,
      },
    },
    order: {
      type: Number,
      required: true,
    },
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: true,
      index: true,
    },
    materials: {
      chapters: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Chapter',
        },
      ],
      lessonPlans: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'LessonPlan',
        },
      ],
    },
    metadata: {
      generatedByAI: {
        type: Boolean,
        default: false,
      },
      generationDate: {
        type: Date,
      },
    },
    userInfo: { type: userInfoSchema, required: true },
  },
  {
    timestamps: true,
  }
);

// Index for difficulty level filtering
questionsSchema.index({
  quizId: 1,
  difficultyLevel: 1,
});

// Index for adaptive practice pool-level retrieval
questionsSchema.index({
  quizId: 1,
  poolLevel: 1,
  difficultyLevel: 1,
  createdAt: 1,
});

// Index for type filtering
questionsSchema.index({
  quizId: 1,
  type: 1,
});

// Compound index for quiz + difficulty + type
questionsSchema.index({
  quizId: 1,
  difficultyLevel: 1,
  type: 1,
});

// Index for creation date sorting (for practice mode)
questionsSchema.index({
  quizId: 1,
  createdAt: 1,
});

const Question = mongoose.model('Question', questionsSchema);

export default Question;
