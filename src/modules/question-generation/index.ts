import {
  QuizDataForQuestionCreation,
  UserData,
  GenerationOptions,
  GeneratedQuestion,
} from './types.js';
import { getRelevantDataSummary, runGenerationWorkflow } from './engine.js';
import { gatherCombinedContent } from './content-service.js';
import { buildPracticePoolAssignments } from './utils.js';

export * from './types.js';
import { getLLMConfigFromModelName } from '../../services/external/llm/model.js';
import { getLLMResponse } from '../../services/external/llm/llm-service.js';
import * as questionPrompts from './prompt-service.js';
import * as MODULE_CONSTANTS from './constants.js';
import { AppError } from '../../utils/AppError.js';
import logger from '../../config/logger.js';
import {
  updateQuizData,
  updateQuizSummary,
} from '../../services/db/quiz/quiz-service.js';
import { validateAndFixAnswer } from './utils.js';
import { validateGeneratedQuestionWithSchema } from './validation.js';

/**
 * generating questions for a quiz
 */
export async function generateQuestions(
  quizData: QuizDataForQuestionCreation,
  userData: UserData,
  options: GenerationOptions = {}
): Promise<GeneratedQuestion[]> {
  quizData.sampleQuestions = quizData.sampleQuestions || [];
  quizData.settings = quizData.settings || {
    questionCount: MODULE_CONSTANTS.DEFAULT_QUESTION_COUNT.toString(),
    difficultyPercentage: MODULE_CONSTANTS.DEFAULT_DIFFICULTY_PERCENTAGE,
  };
  quizData.settings.difficultyPercentage =
    quizData.settings.difficultyPercentage ||
    MODULE_CONSTANTS.DEFAULT_DIFFICULTY_PERCENTAGE;

  try {
    let summary = quizData.summary;

    if (!summary) {
      const hasNoContent =
        (quizData.materials.chapters?.length ?? 0) === 0 &&
        (quizData.materials.lessonPlans?.length ?? 0) === 0 &&
        (quizData.materials?.resources?.length ?? 0) === 0 &&
        !quizData.resourceText;

      if (hasNoContent) {
        // Topic-only: no chapters, lesson plans, or resources. Generate from topic + metadata.
        summary = `No reference content was provided. Generate questions based only on the topic, grade, subject, curriculum, and difficulty level.\nTopic: ${quizData.details.topic}\nGrade: ${quizData.metaData.grade}\nSubject: ${quizData.metaData.subject}\nCurriculum: ${quizData.metaData.curriculum}`;
        await updateQuizData(quizData.quizId, {
          summary,
          resourceText: undefined,
        });
      } else {
        // 1. Gather content
        const combinedContent = await gatherCombinedContent(
          quizData.details.topic,
          quizData.materials.chapters,
          quizData.materials.lessonPlans,
          userData.etherId,
          quizData.materials?.resources,
          quizData.resourceText
        );

        summary = await getRelevantDataSummary(
          combinedContent,
          quizData.details.topic
        );
        await updateQuizData(quizData.quizId, {
          summary,
          resourceText: combinedContent.resourceText,
        });
      }
    }

    // 2. Prepare config
    const modelConfig =
      options.modelConfig ||
      getLLMConfigFromModelName(quizData.model || 'gpt-5');

    // 3. Run Workflow
    return await runGenerationWorkflow(
      { ...quizData, resourceText: quizData.resourceText || undefined },
      userData,
      { ...options, modelConfig, summary }
    );
  } catch (error) {
    logger.error(`QuestionGenerator.generateQuestions error: ${error}`);
    throw error;
  }
}

/**
 * regenerating a single question
 */
export async function regenerateSingleQuestion(
  questionData: any,
  quizData: any & { resourceText?: string | null }
): Promise<any> {
  try {
    const quizObj =
      typeof quizData.toObject === 'function' ? quizData.toObject() : quizData;
    const quizId = quizObj.quizId || quizObj._id?.toString();
    if (!quizId) {
      throw new AppError('Quiz ID not found for question regeneration', 400);
    }
    const targetDifficulty = questionData.difficultyLevel;
    const questionTypes = MODULE_CONSTANTS.QUESTION_TYPES_CONFIG;
    const questionTypeFormat = questionTypes.find(
      (q: any) => q.type === questionData.type
    );

    if (!questionTypeFormat) {
      throw new AppError('Question type not found', 400);
    }

    let summary = quizObj.summary;

    if (!summary) {
      const combinedContent = await gatherCombinedContent(
        quizObj.details?.topic || 'General Topic',
        questionData.materials.chapters,
        questionData.materials.lessonPlans,
        questionData.userInfo.createdBy,
        quizObj.materials?.resources || [],
        quizObj.resourceText
      );

      summary = await getRelevantDataSummary(
        combinedContent,
        quizObj.details?.topic || 'General Topic'
      );

      await updateQuizData(quizId, {
        summary,
        resourceText: combinedContent.resourceText,
      });
    }

    const sampleQuestionsSection =
      await questionPrompts.getQuestionRegenerationPrompt(questionData);

    const prompt = await questionPrompts.getPrompt(
      questionTypeFormat as any,
      targetDifficulty,
      sampleQuestionsSection,
      summary,
      {
        grade: quizObj.metaData?.grade,
        subject: quizObj.metaData?.subject,
        curriculum: quizObj.metaData?.curriculum,
        topic: quizObj.details?.topic,
      },
      quizObj.resourceText ?? quizData.resourceText ?? null
    );

    const modelConfig = getLLMConfigFromModelName(quizObj.model);
    const contentResponse = await getLLMResponse(
      prompt,
      modelConfig,
      questionPrompts.SINGLE_SYSTEM_MESSAGE
    );
    if (!contentResponse) {
      throw new AppError('No content received from LLM', 500);
    }
    const parsed = JSON.parse(contentResponse);
    validateAndFixAnswer(parsed);
    const validatedQuestion = validateGeneratedQuestionWithSchema(
      parsed,
      quizId,
      questionData.order
    );

    return {
      type: validatedQuestion.type,
      difficultyLevel: validatedQuestion.difficultyLevel,
      questionObject: validatedQuestion.data,
      bloomsTaxonomy: validatedQuestion.bloomsTaxonomy,
      materials: questionData.materials,
      metadata: {
        generatedByAI: true,
        generationDate: new Date(),
      },
      order: questionData.order,
    };
  } catch (error) {
    logger.error(`QuestionGenerator.regenerateSingleQuestion error: ${error}`);
    throw error;
  }
}

/**
 * generating practice mode questions based on a reference quiz
 */
export async function generatePracticeQuestions(
  quizData: any,
  userData: UserData,
  totalQuestions: number
): Promise<GeneratedQuestion[]> {
  try {
    // Ensure we have a plain object and extract quizId
    const quizObj =
      typeof quizData.toObject === 'function' ? quizData.toObject() : quizData;
    const quizId = quizObj.quizId || quizObj._id?.toString();

    if (!quizId) {
      throw new AppError('Quiz ID not found in quiz data', 400);
    }

    // Ensure defaults for practice mode
    quizObj.sampleQuestions = quizObj.sampleQuestions || [];
    quizObj.settings = quizObj.settings || {
      questionCount: totalQuestions.toString(),
      difficultyPercentage: MODULE_CONSTANTS.DEFAULT_DIFFICULTY_PERCENTAGE,
    };
    quizObj.settings.difficultyPercentage =
      quizObj.settings.difficultyPercentage ||
      MODULE_CONSTANTS.DEFAULT_DIFFICULTY_PERCENTAGE;

    let summary = quizObj.summary;

    if (!summary) {
      // 1. Gather content from the quiz (which might be a reference quiz)
      const combinedContent = await gatherCombinedContent(
        quizObj.details?.topic || 'Practice Mode',
        quizObj.materials?.chapters || [],
        quizObj.materials?.lessonPlans || [],
        userData.etherId,
        quizObj.materials?.resources || [],
        quizObj.resourceText
      );

      // 2. Summarize
      summary = await getRelevantDataSummary(
        combinedContent,
        quizObj.details?.topic || 'Practice Mode'
      );
      if (quizId) {
        await updateQuizData(quizId, {
          summary,
          resourceText: combinedContent.resourceText,
        });
      }
    }

    // 3. Prepare config
    const modelConfig = getLLMConfigFromModelName(quizObj.model || 'gpt-5');

    // 4. Update settings for practice mode
    const practiceQuizData: QuizDataForQuestionCreation = {
      ...quizObj,
      quizId,
      settings: {
        ...quizObj.settings,
        questionCount: totalQuestions.toString(),
      },
      resourceText: quizObj.resourceText || undefined,
    };

    // 5. Run Workflow
    const practiceAssignments = buildPracticePoolAssignments(totalQuestions);
    return await runGenerationWorkflow(practiceQuizData, userData, {
      modelConfig,
      summary,
      practiceAssignments,
    });
  } catch (error) {
    logger.error(`QuestionGenerator.generatePracticeQuestions error: ${error}`);
    throw error;
  }
}
