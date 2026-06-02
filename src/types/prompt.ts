export type QuestionData = {
  type: string;
  difficultyLevel: string;
  questionObject: {
    question: string;
    options: string[];
    answers: string[];
  };
};
