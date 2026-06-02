import { AppError } from '../../utils/AppError.js';
import * as questionService from '../../services/db/questions/questions-service.js';
import * as quizService from '../../services/db/quiz/quiz-service.js';
import { QUESTION_TYPES } from './constants.js';
import { GeneratedQuestion } from './types.js';

export type TeacherQuestionInput = {
  'Question Type': string;
  Question: string;
  Options: string[];
  Answers: string[];
};

type InternalType =
  | 'mcq-single-select'
  | 'mcq-multiple-select'
  | 'slider'
  | 'true_or_false';

const DEFAULT_DIFFICULTY = 'medium';
const DEFAULT_SLIDER_MIN = 0;
const DEFAULT_SLIDER_MAX = 100;

function mapQuestionType(questionType: string): InternalType {
  const normalized = questionType.trim().toLowerCase();
  if (
    normalized.includes('multiple') &&
    (normalized.includes('correct') || normalized.includes('multiple'))
  ) {
    return 'mcq-multiple-select';
  }
  if (
    normalized.includes('single') ||
    (normalized.includes('multiple') && normalized.includes('one correct'))
  ) {
    return 'mcq-single-select';
  }
  if (normalized.includes('slider')) {
    return 'slider';
  }
  if (
    normalized.includes('true') &&
    (normalized.includes('false') || normalized.includes('or'))
  ) {
    return 'true_or_false';
  }
  return 'mcq-single-select';
}

function parseSliderOptions(options: string[]): { min: number; max: number } {
  let min = DEFAULT_SLIDER_MIN;
  let max = DEFAULT_SLIDER_MAX;
  for (const opt of options) {
    const lower = opt.trim().toLowerCase();
    const minMatch = lower.match(/min:\s*(\d+)/);
    const maxMatch = lower.match(/max:\s*(\d+)/);
    if (minMatch) min = parseInt(minMatch[1], 10);
    if (maxMatch) max = parseInt(maxMatch[1], 10);
  }
  return { min, max };
}

function mapToQuestionObject(
  input: TeacherQuestionInput,
  type: InternalType,
  rowIndex: number
): Record<string, unknown> {
  const question = input.Question?.trim() || '';
  const options = input.Options || [];
  const answers = input.Answers || [];

  if (!question) {
    throw new AppError(
      `Teacher question at index ${rowIndex + 1}: Question text is required.`,
      400
    );
  }

  switch (type) {
    case 'mcq-single-select': {
      if (options.length < 2) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: MCQ single-select requires at least 2 options.`,
          400
        );
      }
      const answer = answers[0];
      if (answer === undefined || answer === null) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Answer is required.`,
          400
        );
      }
      if (!options.includes(answer)) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Answer must be one of the options.`,
          400
        );
      }
      return {
        question,
        options,
        answer,
        explanation: 'Teacher provided',
      };
    }

    case 'mcq-multiple-select': {
      if (options.length < 2) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: MCQ multiple-select requires at least 2 options.`,
          400
        );
      }
      if (!Array.isArray(answers) || answers.length === 0) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: At least one answer is required.`,
          400
        );
      }
      const invalid = answers.filter((a: string) => !options.includes(a));
      if (invalid.length > 0) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Each answer must be one of the options.`,
          400
        );
      }
      return {
        question,
        options,
        answer: answers,
        explanation: 'Teacher provided',
      };
    }

    case 'slider': {
      const { min, max } = parseSliderOptions(options);
      if (min >= max) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Slider maximum must be greater than minimum.`,
          400
        );
      }
      const answerStr = answers[0];
      if (answerStr === undefined || answerStr === null) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Slider answer is required.`,
          400
        );
      }
      const answerNum = Number(answerStr);
      if (Number.isNaN(answerNum)) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Slider answer must be a number.`,
          400
        );
      }
      if (answerNum < min || answerNum > max) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Slider answer must be between ${min} and ${max}.`,
          400
        );
      }
      return {
        question,
        minimum: min,
        maximum: max,
        answer: answerNum,
        explanation: 'Teacher provided',
      };
    }

    case 'true_or_false': {
      const answerStr = answers[0];
      if (answerStr === undefined || answerStr === null) {
        throw new AppError(
          `Teacher question at index ${rowIndex + 1}: Answer must be True or False.`,
          400
        );
      }
      const lower = String(answerStr).trim().toLowerCase();
      if (lower === 'true') {
        return {
          question,
          answer: true,
          explanation: 'Teacher provided',
        };
      }
      if (lower === 'false') {
        return {
          question,
          answer: false,
          explanation: 'Teacher provided',
        };
      }
      throw new AppError(
        `Teacher question at index ${rowIndex + 1}: Answer must be True or False.`,
        400
      );
    }

    default:
      return {
        question,
        options,
        answer: answers[0],
        explanation: 'Teacher provided',
      };
  }
}

export type PersistTeacherQuestionsParams = {
  quizId: string;
  teacherQuestions: TeacherQuestionInput[];
  materials: { chapters: string[]; lessonPlans: string[] };
  userInfo: {
    name?: string;
    email?: string;
    createdBy?: string;
    updatedBy?: string;
  };
};

/**
 * Maps teacher-added questions to DB format, validates each, and persists them.
 * Throws AppError (400) on first validation failure with a clear message and row index.
 * Returns created questions in the shape needed for existingQuestions in the prompt.
 */
export async function persistTeacherQuestions(
  params: PersistTeacherQuestionsParams
): Promise<GeneratedQuestion[]> {
  const { quizId, teacherQuestions, materials, userInfo } = params;
  const result: GeneratedQuestion[] = [];

  for (let i = 0; i < teacherQuestions.length; i++) {
    const input = teacherQuestions[i];
    const type = mapQuestionType(input['Question Type']);
    const questionObject = mapToQuestionObject(input, type, i);

    const questionForDb = {
      quizId,
      type,
      difficultyLevel: DEFAULT_DIFFICULTY,
      bloomsTaxonomy: [] as string[],
      questionObject,
      order: i + 1,
      metadata: {
        generatedByAI: false,
        generationDate: new Date(),
      },
      materials: {
        chapters: materials.chapters || [],
        lessonPlans: materials.lessonPlans || [],
      },
      userInfo: {
        name: userInfo.name ?? '',
        email: userInfo.email ?? '',
        createdBy: userInfo.createdBy ?? '',
        updatedBy: userInfo.updatedBy ?? '',
      },
    };

    const created = await questionService.createQuestion(questionForDb);

    result.push({
      _id: created._id.toString(),
      type: type as GeneratedQuestion['type'],
      difficultyLevel: DEFAULT_DIFFICULTY as 'easy' | 'medium' | 'hard',
      bloomsTaxonomy: created.bloomsTaxonomy ?? [],
      question: created.questionObject as GeneratedQuestion['question'],
      generatedByAI: false,
      order: created.order,
    });
  }

  if (result.length > 0) {
    await quizService.updateQuizQuestionCount(quizId);
  }

  return result;
}
