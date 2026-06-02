import { Request, Response } from 'express';
import { validateObjectId } from '../validations/helpers/objectId-validation.js';
import * as questionService from '../services/db/questions/questions-service.js';
import * as QuestionGenerator from '../modules/question-generation/index.js';
import { AppError } from '../utils/AppError.js';
import * as QuestionSchema from '../modules/question-generation/validation.js';
import { generateFileName } from '../utils/helpers/generate-file-name.js';
import { uploadFile } from '../services/external/s3/upload-file.js';
import * as quizService from '../services/db/quiz/quiz-service.js';
import { parseIfString } from '../utils/helpers/parser-string.js';
import * as defaultQuizConfigService from '../services/db/default-config/default-quiz-config-service.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getQuestionById = asyncHandler(
  async (req: Request, res: Response) => {
    const { questionId } = req.params;
    validateObjectId(questionId);
    const question = await questionService.getQuestionById(questionId);
    res.status(200).json({
      success: true,
      message: 'Question fetched successfully!',
      data: question,
    });
  },
  'question-controller.getQuestionById'
);

export const createQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    const file = req.file;
    const questionData = QuestionSchema.createQuestionSchema.parse({
      ...req.body,
      questionObject: {
        ...req.body.questionObject,
        minimum: Number(req.body.questionObject.minimum),
        maximum: Number(req.body.questionObject.maximum),
      },
    });

    const quizId = questionData.quizId;

    if (!quizId) {
      throw new AppError('Quiz ID is required', 400);
    }

    validateObjectId(quizId);

    const isImageBasedQuestion = questionData.type.includes('image-based');

    if (isImageBasedQuestion) {
      if (!file) {
        throw new AppError('Image is required for image-based questions', 400);
      }

      const fileExtension = file.originalname.split('.').pop() || 'png';
      const imageKey = await generateFileName(fileExtension, 'questions');
      const { url } = await uploadFile(imageKey, file.buffer, file.mimetype);
      if ('image' in questionData.questionObject) {
        questionData.questionObject.image = url;
      }
    }

    const quizData = await quizService.getQuizById(quizId);

    if (!quizData) {
      throw new AppError('Quiz not found', 404);
    }

    // Check question limit from default quiz config
    const currentQuestionCount =
      await questionService.countQuestionsByQuizId(quizId);

    // Get default quiz config - try each division since quiz has array of divisions
    const quizMetaData = quizData.metaData;

    if (!quizMetaData) {
      throw new AppError('Quiz metadata not found', 404);
    }
    const divisions = Array.isArray(quizMetaData.division)
      ? quizMetaData.division
      : [quizMetaData.division];

    let defaultQuizConfig = null;
    for (const division of divisions) {
      defaultQuizConfig =
        await defaultQuizConfigService.getDefaultQuizConfigByFilter({
          school: quizMetaData.school,
          curriculum: quizMetaData.curriculum,
          grade: quizMetaData.grade,
          division: division.toString(),
          subject: quizMetaData.subject,
        });
      if (defaultQuizConfig) {
        break;
      }
    }

    // Use default maxQuestions of 20 if no config is found
    const maxQuestions = defaultQuizConfig?.maxQuestions ?? 20;

    if (currentQuestionCount >= maxQuestions) {
      throw new AppError(
        `Question limit reached. Maximum ${maxQuestions} questions allowed for this quiz configuration.`,
        400
      );
    }

    const question = await questionService.createQuestion({
      ...questionData,
      quizId: quizData._id.toString(),
      questionObject: {
        ...questionData.questionObject,
      },
      metadata: {
        generatedByAI: false,
        generationDate: new Date(),
      },
      materials: {
        chapters:
          quizData.materials?.chapters?.map(chapter => chapter.toString()) ||
          [],
        lessonPlans:
          quizData.materials?.lessonPlans?.map(lessonPlan =>
            lessonPlan.toString()
          ) || [],
      },
      userInfo: {
        name: req.user?.name,
        email: req.user?.email,
        createdBy: req.user?.etherId,
        updatedBy: req.user?.etherId,
      },
    });

    await quizService.updateQuizQuestionCount(quizId);

    res.status(200).json({
      success: true,
      message: 'Question created successfully!',
      data: question,
    });
  },
  'question-controller.createQuestion'
);

export const updateQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    const file = req.file;
    const { questionId } = req.params;
    validateObjectId(questionId);

    const options = parseIfString(req.body.questionObject?.options);

    const answer = parseIfString(req.body.questionObject?.answer);

    const generatedByAI =
      req.body.metadata?.generatedByAI === 'true' ||
      req.body.metadata?.generatedByAI === true;
    const questionData = QuestionSchema.updateQuestionSchema.parse({
      type: req.body.type,
      difficultyLevel: req.body.difficultyLevel,
      order: req.body.order,
      questionObject: {
        type: req.body.type,
        question: req.body.questionObject?.question,
        answer: answer,
        ...(options !== undefined && { options }),
        ...(req.body.questionObject?.minimum != null && {
          minimum: Number(req.body.questionObject.minimum),
        }),
        ...(req.body.questionObject?.maximum != null && {
          maximum: Number(req.body.questionObject.maximum),
        }),
        image: req.body.questionObject?.image || null,
        explanation: req.body.questionObject?.explanation || null,
        ...(req.body.type === 'fill_in_the_blanks' && {
          title: req.body.questionObject?.title,
          instructions: req.body.questionObject?.instructions,
          sentence: req.body.questionObject?.sentence,
          blanks: req.body.questionObject?.blanks,
          options: req.body.questionObject?.options,
          explanation: req.body.questionObject?.explanation || null,
        }),
        ...(req.body.type === 'match_the_following' && {
          title: req.body.questionObject?.title,
          instructions: req.body.questionObject?.instructions,
          leftColumn: req.body.questionObject?.leftColumn,
          rightColumn: req.body.questionObject?.rightColumn,
          explanation: req.body.questionObject?.explanation || null,
        }),
      },
      metadata: {
        generatedByAI,
        generationDate: new Date(),
      },
    });

    const isImageBasedQuestion = questionData.type.includes('image-based');

    if (isImageBasedQuestion) {
      if (file) {
        const fileExtension = file.originalname.split('.').pop() || 'png';
        const imageKey = await generateFileName(fileExtension, 'questions');
        const { url } = await uploadFile(imageKey, file.buffer, file.mimetype);
        if ('image' in questionData.questionObject) {
          questionData.questionObject.image = url;
        }
      } else if (
        'image' in questionData.questionObject &&
        !questionData.questionObject.image
      ) {
        throw new AppError('Image is required for image-based questions', 400);
      }
    }

    const question = await questionService.updateQuestion(
      questionId,
      questionData
    );

    res.status(200).json({
      success: true,
      message: 'Question updated successfully!',
      data: question,
    });
  },
  'question-controller.updateQuestion'
);

export const regenerateQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    const { questionId } = req.params;
    validateObjectId(questionId);

    const oldQuestion = await questionService.getQuestionById(questionId);
    if (!oldQuestion) {
      throw new AppError('Question not found', 404);
    }

    const quizData = await quizService.getQuizById(
      oldQuestion?.quizId?.toString() || ''
    );

    const newQuestion = await QuestionGenerator.regenerateSingleQuestion(
      oldQuestion,
      quizData
    );

    const updatedQuestion = await questionService.updateQuestion(
      questionId,
      newQuestion
    );

    res.status(200).json({
      success: true,
      message: 'Question regenerated successfully!',
      data: updatedQuestion,
    });
  },
  'question-controller.regenerateQuestion'
);

export const reorderQuestions = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    validateObjectId(quizId);
    const { questionsOrder } = req.body;
    if (!questionsOrder || !Array.isArray(questionsOrder)) {
      throw new AppError(
        'Questions order is required and must be an array',
        400
      );
    }
    for (const question of questionsOrder) {
      validateObjectId(question.questionId);
      await questionService.updateQuestionsOrder(
        question.questionId,
        question.order
      );
    }

    const questions = await questionService.getQuestionsByQuizId(quizId);

    res.status(200).json({
      success: true,
      message: 'Questions reordered successfully!',
      data: questions,
    });
  },
  'question-controller.reorderQuestions'
);

export const deleteQuestionByIdAndReturnRemainingQuestions = asyncHandler(
  async (req: Request, res: Response) => {
    const { questionId } = req.params;

    validateObjectId(questionId);

    const remainingQuestions =
      await questionService.deleteQuestionByIdAndReturnRemainingQuestions(
        questionId
      );

    if (remainingQuestions && remainingQuestions.length > 0) {
      const quizId = remainingQuestions[0].quizId.toString();
      await quizService.updateQuizQuestionCount(quizId);
    }

    res.status(200).json({
      success: true,
      message: 'Question deleted successfully!',
      data: remainingQuestions,
    });
  },
  'question-controller.deleteQuestionByIdAndReturnRemainingQuestions'
);
