export type DefaultQuizConfig = {
  _id: string;
  school: string;
  curriculum: string;
  grade: string;
  division: string;
  subject: string;
  maxQuestions: number;
  userInfo: {
    createdBy: string;
    updatedBy: string;
  };
  difficultyBreakup: DifficultyBreakup;
  createdAt: Date;
  updatedAt: Date;
};

export type DefaultQuizConfigFilter = Pick<
  DefaultQuizConfig,
  'school' | 'curriculum' | 'grade' | 'subject' | 'division'
>;

export type CreateDefaultQuizConfig = Pick<
  DefaultQuizConfig,
  | 'school'
  | 'curriculum'
  | 'grade'
  | 'subject'
  | 'division'
  | 'difficultyBreakup'
  | 'maxQuestions'
>;

export type UpdateDefaultQuizConfig = Pick<
  DefaultQuizConfig,
  'difficultyBreakup' | 'maxQuestions'
>;

export type DifficultyBreakup = {
  easy: number;
  medium: number;
  hard: number;
};
