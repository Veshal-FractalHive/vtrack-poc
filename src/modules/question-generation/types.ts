import mongoose from 'mongoose';
import { LLMConfig } from '../../services/external/llm/model.js';

export type QuizDataForQuestionCreation = {
  quizId: string;
  details: {
    topic: string;
    title: string;
    duration: number;
  };
  metaData: {
    school: string;
    curriculum: string;
    grade: string;
    division?: string[] | null;
    subject: string;
  };
  materials: {
    chapters: string[];
    lessonPlans: string[];
    resources?: string[];
  };
  settings: {
    questionCount: string;
    difficultyPercentage: {
      easy: number;
      medium: number;
      hard: number;
    };
  };
  sampleQuestions: {
    'Question Type': string;
    Question: string;
    Options: string[];
    Answers: string[];
  }[];
  teacherAddedQuestions?: {
    'Question Type': string;
    Question: string;
    Options: string[];
    Answers: string[];
  }[];
  resourceText?: string | null;
  model?: string;
  summary?: string;
};

export type GeneratedQuestion = {
  _id: string;
  order?: number;
  type:
    | 'mcq-single-select'
    | 'mcq-multiple-select'
    | 'slider'
    | 'fill_in_the_blanks'
    | 'match_the_following'
    | 'true_or_false';
  difficultyLevel: 'easy' | 'medium' | 'hard';
  poolLevel?: 1 | 2 | 3 | null;
  bloomsTaxonomy?: string[];
  question:
    | {
        question: string;
        options?: string[];
        minimum?: number;
        maximum?: number;
        answer: string | string[];
      }
    | {
        title: string;
        instructions: string;
        sentence: string[];
        blanks: { id: string; correctWord: string }[];
        options: string[];
        explanation?: string;
      }
    | {
        title: string;
        instructions: string;
        leftColumn: { id: string; text: string }[];
        rightColumn: { id: string; text: string }[];
        explanation?: string;
      }
    | {
        question: string;
        answer: boolean;
      };
  generatedByAI?: boolean;
};

export type QuestionTypeFormat = {
  type:
    | 'mcq-single-select'
    | 'mcq-multiple-select'
    | 'slider'
    | 'fill_in_the_blanks'
    | 'match_the_following'
    | 'true_or_false';
  description: string;
  prompt: string;
  exampleFormat: any;
};

export type DifficultyDistribution = {
  easy: number;
  medium: number;
  hard: number;
};

export type CombinedContent = {
  chapters: any[]; // Vector data from Pinecone
  lessonPlans: any[]; // Lesson plan sections from EasyPlan API
  resourceText?: string;
  relevantSummary?: string;
};

export type OpenAIQuestionResponse = {
  type:
    | 'mcq-single-select'
    | 'mcq-multiple-select'
    | 'slider'
    | 'fill_in_the_blanks'
    | 'match_the_following'
    | 'true_or_false';
  difficultyLevel: 'easy' | 'medium' | 'hard';
  bloomsTaxonomy?: string[];
  data: any;
};

export interface QuestionDocument {
  type: string;
  difficultyLevel: string;
  poolLevel?: 1 | 2 | 3 | null;
  bloomsTaxonomy?: string[];
  questionObject: any;
  quizId: mongoose.Types.ObjectId;
  materials?: {
    chapters?: mongoose.Types.ObjectId[];
    lessonPlans?: mongoose.Types.ObjectId[];
  };
  metadata?: {
    generatedByAI?: boolean;
    generationDate?: Date;
  };
  userInfo: {
    createdBy: string;
    updatedBy: string;
  };
}

export interface UserData {
  etherId: string;
  name: string;
  school: string;
  role: string;
  email: string;
  academicYear: {
    from: string;
    to: string;
    id: string;
  };
}

export interface GenerationOptions {
  modelConfig?: Partial<LLMConfig>;
  onQuestion?: (question: GeneratedQuestion) => void;
  summary?: string;
  combinedContent?: CombinedContent; // Kept for gathering phase, but generation will use summary
  /** When teacher questions exist: order index for first AI-generated question. */
  startOrder?: number;
  /** Teacher-created (or existing) questions to include in prompt so AI does not duplicate. */
  existingQuestions?: GeneratedQuestion[];
  /** Override how many questions to generate (e.g. remainder after teacher count). */
  totalToGenerate?: number;
  /** Deterministic per-question assignment (difficulty + poolLevel). */
  practiceAssignments?: PracticeQuestionAssignment[];
}

export interface ProcessedQuestionResult {
  allQuestions: GeneratedQuestion[];
  failedQuestions: Array<{ parsed: any; error: string }>;
}

export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type PracticePoolLevel = 1 | 2 | 3;
export type PracticeQuestionAssignment = {
  poolLevel: PracticePoolLevel;
  difficultyLevel: DifficultyLevel;
};
