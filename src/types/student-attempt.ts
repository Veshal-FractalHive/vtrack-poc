export interface UpsertStudentAttemptParams {
  quizId: string;
  questionId: string;
  studentInfo: {
    etherId: string;
    name: string;
    email: string;
    school: string;
    curriculum: string;
    grade: string;
    division: string;
  };
  response: {
    questionId: string;
    studentAnswer: any;
    isCorrect: boolean;
    point: number;
    questionTimeSpent: number;
  };
  status: string;
  totalTimeSpent: number;
  totalQuestions: number;
}
