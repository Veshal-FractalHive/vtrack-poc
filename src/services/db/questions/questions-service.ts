import Question from '../../../models/db/questions-model.js';

export const getQuestionById = async (questionId: string) =>
  await Question.findById(questionId);

export const getQuestionsByQuizId = async (quizId: string) =>
  await Question.find({ quizId }).sort({ order: 1 }).lean();

export const getQuestionsByQuizIdPaginated = async (
  quizId: string,
  page: number,
  limit: number,
  sortField: string = 'order',
  sortOrder: 'asc' | 'desc' = 'asc'
) => {
  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const [questions, totalCount] = await Promise.all([
    Question.find({ quizId })
      .sort({ [sortField]: sortDirection })
      .skip(skip)
      .limit(limit)
      .lean(),
    Question.countDocuments({ quizId }),
  ]);
  return {
    questions,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
    totalCount,
    limit,
  };
};

export const countQuestionsByQuizId = async (quizId: string) =>
  await Question.countDocuments({ quizId });

export const createQuestion = async (questionData: any) =>
  await Question.create(questionData);

export const updateQuestion = async (questionId: string, questionData: any) =>
  await Question.findByIdAndUpdate(questionId, questionData, {
    new: true,
  });

export const updateQuestionsOrder = async (questionId: string, order: number) =>
  await Question.findByIdAndUpdate(questionId, { order }, { new: true });

export const deleteQuestionByIdAndReturnRemainingQuestions = async (
  questionId: string
) => {
  const deletedQuestion = await Question.findByIdAndDelete(questionId);

  if (!deletedQuestion) {
    return null;
  }

  const remainingQuestions = await Question.find({
    quizId: deletedQuestion?.quizId,
  });
  return remainingQuestions;
};

export const deleteAllQuestionsByQuizId = async (quizId: string) =>
  await Question.deleteMany({ quizId });
