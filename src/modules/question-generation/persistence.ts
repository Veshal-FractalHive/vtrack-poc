import moment from 'moment';
import * as questionService from '../../services/db/questions/questions-service.js';
import * as quizService from '../../services/db/quiz/quiz-service.js';
import { AppError } from '../../utils/AppError.js';
import logger from '../../config/logger.js';
import { GeneratedQuestion, UserData } from './types.js';

export async function validateQuizExists(quizId: string): Promise<void> {
  const quizExists = await quizService.getQuizById(quizId);
  if (!quizExists) {
    logger.warn(`Quiz ${quizId} was not found or deleted`);
    throw new AppError('Quiz not found', 404);
  }
}

export async function saveGeneratedQuestion(
  parsed: any,
  quizId: string,
  order: number,
  userData: UserData,
  materials: { chapters: string[]; lessonPlans: string[] },
  poolLevel?: 1 | 2 | 3
): Promise<GeneratedQuestion> {
  const bloomsTaxonomy = Array.isArray(parsed.bloomsTaxonomy)
    ? parsed.bloomsTaxonomy
    : [];

  const questionForDb = {
    quizId: quizId,
    type: parsed.type,
    difficultyLevel: parsed.difficultyLevel,
    poolLevel: poolLevel ?? parsed.poolLevel ?? null,
    bloomsTaxonomy,
    questionObject: parsed.data,
    order: order,
    metadata: {
      generatedByAI: true,
      generationDate: moment().toDate(),
    },
    userInfo: {
      name: userData.name,
      email: userData.email,
      createdBy: userData.etherId,
      updatedBy: userData.etherId,
    },
    materials: materials,
    academicYear: userData.academicYear,
  };

  const createdQuestion = await questionService.createQuestion(questionForDb);

  return {
    _id: createdQuestion._id.toString(),
    type: parsed.type,
    difficultyLevel: parsed.difficultyLevel,
    poolLevel: (createdQuestion.poolLevel ?? null) as 1 | 2 | 3 | null,
    bloomsTaxonomy: createdQuestion.bloomsTaxonomy ?? bloomsTaxonomy,
    question: parsed.data,
    generatedByAI: true,
    order: createdQuestion.order,
  };
}

export async function countQuestionsByQuizId(quizId: string): Promise<number> {
  return questionService.countQuestionsByQuizId(quizId);
}

export async function getQuestionsByQuizId(
  quizId: string
): Promise<GeneratedQuestion[]> {
  const dbQuestions = await questionService.getQuestionsByQuizId(quizId);
  return dbQuestions.map((q: any) => ({
    _id: q._id.toString(),
    type: q.type,
    difficultyLevel: q.difficultyLevel,
    bloomsTaxonomy: q.bloomsTaxonomy ?? [],
    question: q.questionObject,
    generatedByAI: q.metadata?.generatedByAI || true,
    order: q.order,
  }));
}

export async function updateQuizQuestionCount(quizId: string): Promise<void> {
  await quizService.updateQuizQuestionCount(quizId);
}
