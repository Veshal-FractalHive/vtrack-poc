import moment from 'moment';
import { TARGET_PRACTICE_QUESTIONS } from '../../../utils/constants/quiz.js';
import * as quizService from '../../db/quiz/quiz-service.js';
import * as questionService from '../../db/questions/questions-service.js';
import * as QuestionGenerator from '../../../modules/question-generation/index.js';
import { AppError } from '../../../utils/AppError.js';
import logger from '../../../config/logger.js';

type JobData = {
  quizId: string;
  targetCount?: number;
  status?: string;
};

export async function createPracticeModeQuestionsJob(jobData: JobData) {
  const startTime = moment.now();
  const { quizId, targetCount = TARGET_PRACTICE_QUESTIONS } = jobData;

  const quiz = await quizService.getQuizById(quizId);
  if (!quiz) {
    throw new AppError(`Quiz ${quizId} not found`, 404);
  }

  const existingCount = await questionService.countQuestionsByQuizId(quizId);

  if (existingCount >= targetCount) {
    logger.info(
      `Questions complete for quiz ${quizId} (${existingCount}/${targetCount})`
    );
    return {
      message: 'Questions already complete',
      quizId,
      count: existingCount,
      duration: moment.now() - startTime,
    };
  }

  const remainingCount = targetCount - existingCount;
  logger.info(
    `Generating ${remainingCount} questions for quiz ${quizId} (${existingCount} exist)`
  );

  const userData = {
    etherId: quiz.userInfo?.createdBy || 'system',
    school: quiz.metaData?.school || '',
    role: 'teacher',
    email: quiz.userInfo?.email || '',
    name: quiz.userInfo?.name || '',
    academicYear: {
      from: quiz.academicYear?.from || '',
      to: quiz.academicYear?.to || '',
      id: quiz.academicYear?.id || '',
    },
  };

  await QuestionGenerator.generatePracticeQuestions(
    quiz,
    userData,
    remainingCount
  );

  const duration = moment.now() - startTime;
  logger.info(
    `Completed question generation for quiz ${quizId} in ${duration}ms`
  );

  return {
    message: 'Practice mode questions created successfully!',
    quizId,
    generated: remainingCount,
    total: targetCount,
    duration,
  };
}
