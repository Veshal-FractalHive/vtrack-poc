import mongoose from 'mongoose';

export type Quiz = {
  _id: mongoose.Types.ObjectId;
  school: string;
  curriculum: string;
  grade: string;
  division: string;
  subject: string;
  topic: string;
  title: string;
  duration: number;
  userInfo: {
    createdBy: string;
    updatedBy: string;
  };
  difficultyBreakup: DifficultyBreakup;
  startDate: Date;
  endDate: Date;
  allowRetake: boolean;
  chapters: string[];
  lessonPlans: string[];
};

export type DifficultyBreakup = {
  easy: number;
  medium: number;
  hard: number;
};

export type CreateQuiz = Pick<
  Quiz,
  | 'curriculum'
  | 'grade'
  | 'division'
  | 'subject'
  | 'topic'
  | 'title'
  | 'duration'
  | 'difficultyBreakup'
  | 'startDate'
  | 'endDate'
  | 'allowRetake'
  | 'chapters'
  | 'lessonPlans'
>;
