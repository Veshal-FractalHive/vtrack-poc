import { LLMConfig, LLMProvider } from '../../services/external/llm/model.js';
import {
  getLLMResponse,
  streamLLMBatchResponse,
} from '../../services/external/llm/llm-service.js';
import * as questionPrompts from './prompt-service.js';
import * as MODULE_CONSTANTS from './constants.js';
import logger from '../../config/logger.js';
import {
  GeneratedQuestion,
  UserData,
  QuizDataForQuestionCreation,
  GenerationOptions,
  CombinedContent,
  PracticeQuestionAssignment,
} from './types.js';
import {
  validateAndFixAnswer,
  calculateDifficultyCounts,
  getShuffledDifficultyAssignments,
} from './utils.js';
import { saveGeneratedQuestion, validateQuizExists } from './persistence.js';
import { validateGeneratedQuestionWithSchema } from './validation.js';

const QUIZ_VALIDATION_INTERVAL = 5;

/**
 * Handles processing of a single raw question from LLM
 */
async function processRawQuestion(
  parsed: any,
  assignments: PracticeQuestionAssignment[],
  assignmentIndex: number,
  order: number,
  quizId: string,
  userData: UserData,
  quizData: QuizDataForQuestionCreation,
  onQuestion?: (q: GeneratedQuestion) => void
): Promise<GeneratedQuestion | null> {
  try {
    if (assignmentIndex >= assignments.length) {
      logger.warn(
        `Skipping extra generated question beyond target at index ${assignmentIndex}`
      );
      return null;
    }

    if (!parsed || !parsed.type || !parsed.difficultyLevel || !parsed.data) {
      logger.error(
        `Invalid question structure received: ${JSON.stringify(parsed)}`
      );
      return null;
    }

    if (parsed.type === 'fill_in_the_blanks') {
      logger.info(
        `Received fill_in_the_blanks question from LLM: ${JSON.stringify(
          parsed,
          null,
          2
        )}`
      );
    }

    if (parsed.type === 'match_the_following') {
      logger.info(
        `Received match_the_following question from LLM: ${JSON.stringify(
          parsed,
          null,
          2
        )}`
      );
    }

    if (parsed.type === 'true_or_false') {
      logger.info(
        `Received true_or_false question from LLM: ${JSON.stringify(
          parsed,
          null,
          2
        )}`
      );
    }

    // Override difficulty/poolLevel if assignment exists
    const assignment = assignments[assignmentIndex];
    if (assignment) {
      parsed.difficultyLevel = assignment.difficultyLevel;
      parsed.poolLevel = assignment.poolLevel;
    }

    // Business logic: validate and fix format
    validateAndFixAnswer(parsed);
    const validatedQuestion = validateGeneratedQuestionWithSchema(
      parsed,
      quizId,
      order
    );

    // Persistence
    const generatedQuestion = await saveGeneratedQuestion(
      validatedQuestion,
      quizId,
      order,
      userData,
      {
        chapters: quizData.materials.chapters,
        lessonPlans: quizData.materials.lessonPlans,
      },
      assignment?.poolLevel
    );

    if (onQuestion) {
      onQuestion(generatedQuestion);
    }

    return generatedQuestion;
  } catch (err) {
    if (parsed?.type === 'fill_in_the_blanks') {
      logger.error(
        `Error processing fill_in_the_blanks question: ${err}. Raw payload: ${JSON.stringify(
          parsed,
          null,
          2
        )}`
      );
    } else if (parsed?.type === 'match_the_following') {
      logger.error(
        `Error processing match_the_following question: ${err}. Raw payload: ${JSON.stringify(
          parsed,
          null,
          2
        )}`
      );
    } else if (parsed?.type === 'true_or_false') {
      logger.error(
        `Error processing true_or_false question: ${err}. Raw payload: ${JSON.stringify(
          parsed,
          null,
          2
        )}`
      );
    } else {
      logger.error(`Error processing individual question: ${err}`);
    }
    return null;
  }
}

/**
 * Filters and summarizes content relevant to the topic using gpt-4o-mini.
 * When no content is provided, returns a topic-only instruction so questions can be generated from topic + metadata.
 */
export async function getRelevantDataSummary(
  content: CombinedContent,
  topic: string
): Promise<string> {
  const hasNoContent =
    (content.chapters?.length ?? 0) === 0 &&
    (content.lessonPlans?.length ?? 0) === 0 &&
    !content.resourceText;

  if (hasNoContent) {
    logger.info(
      `No reference content for topic "${topic}"; using topic-only instruction for question generation.`
    );
    return `No reference content was provided. Generate questions based only on the topic, grade, subject, curriculum, and difficulty level. Topic: ${topic}`;
  }

  logger.info(
    `Generating summary for topic: "${topic}" using content with ${content.resourceText?.length || 0} resource characters, ${content.chapters.length} chapters, and ${content.lessonPlans.length} lesson plan sections.`
  );

  const prompt = `
    You are an expert educational content curator. 
    Below is a collection of content (lesson plans and chapter segments) related to multiple topics.
    
    TASK:
    Extract and summarize ONLY the information relevant to the topic: "${topic}".
    Focus on key concepts, definitions, and specific details from the provided lesson plans, chapters, and PDF resources.
    The goal is to create a comprehensive but concise summary that will be used to generate educational questions.
    If the content is not relevant to the topic, return a brief note saying "No relevant content found for this topic."

    CONTENT:
    - Chapters/Segments: ${JSON.stringify(content.chapters, null, 2)}
    - Lesson Plans: ${JSON.stringify(content.lessonPlans, null, 2)}
    - PDF Resources: ${content.resourceText || 'None provided'}

    SUMMARY:
  `;

  try {
    const modelConfig: Partial<LLMConfig> = {
      provider: LLMProvider.OPENAI,
      model: 'gpt-4o-mini',
    };

    const summary = await getLLMResponse(
      prompt,
      modelConfig,
      'You are a helpful assistant that summarizes educational content.'
    );
    logger.info(
      `Summary generated for topic "${topic}": ${summary.length} characters.`
    );
    return summary;
  } catch (error) {
    logger.error(`Error in getRelevantDataSummary: ${error}`);
    return ''; // Return empty string to fallback to original content
  }
}

/**
 * Orchestrates batch question generation with recovery
 */
export async function runGenerationWorkflow(
  quizData: QuizDataForQuestionCreation,
  userData: UserData,
  options: GenerationOptions & {
    startOrder?: number;
    existingQuestions?: GeneratedQuestion[];
    totalToGenerate?: number;
  }
): Promise<GeneratedQuestion[]> {
  const { quizId } = quizData;
  const totalQuestions =
    options.totalToGenerate ??
    (parseInt(quizData.settings.questionCount, 10) || 10);
  const startOrder = options.startOrder ?? 1;
  const allGenerated: GeneratedQuestion[] = [];

  await validateQuizExists(quizId);

  // 1. Setup difficulty distribution
  const difficultyPercentage =
    quizData.settings?.difficultyPercentage ||
    MODULE_CONSTANTS.DEFAULT_DIFFICULTY_PERCENTAGE;
  const counts = calculateDifficultyCounts(
    totalQuestions,
    difficultyPercentage
  );
  const defaultAssignments = getShuffledDifficultyAssignments(counts).map(
    difficulty => ({ difficultyLevel: difficulty, poolLevel: 1 as const })
  );
  const assignments = options.practiceAssignments || defaultAssignments;

  // 2. Prepare Prompt
  const sampleQuestionsSection =
    quizData.sampleQuestions && quizData.sampleQuestions.length > 0
      ? await questionPrompts.getSampleQuestionSectionForCreatePrompt(
          quizData.sampleQuestions as any
        )
      : '';

  const batchPrompt = await questionPrompts.getBatchPrompt(
    [] as any,
    assignments.map(a => a.difficultyLevel),
    totalQuestions,
    sampleQuestionsSection,
    options.summary || '',
    {
      grade: quizData.metaData.grade,
      subject: quizData.metaData.subject,
      curriculum: quizData.metaData.curriculum,
      topic: quizData.details.topic,
    },
    options.summary ? undefined : quizData.resourceText,
    options.existingQuestions
  );

  console.log('Batch Prompt: ----  ', batchPrompt);

  // 3. Execution (Streaming)
  let currentOrder = startOrder;
  let successCount = 0;
  let failureCount = 0;

  logger.info(`Starting question generation for Quiz: ${quizId}`);
  logger.info(`Target question count: ${totalQuestions}`);
  logger.info(
    `Expected difficulty distribution: Easy: ${difficultyPercentage.easy}%, Medium: ${difficultyPercentage.medium}%, Hard: ${difficultyPercentage.hard}%`
  );

  try {
    await streamLLMBatchResponse(
      batchPrompt,
      async parsed => {
        if (allGenerated.length >= totalQuestions) {
          return false;
        }

        if (
          currentOrder > startOrder &&
          (currentOrder - startOrder) % QUIZ_VALIDATION_INTERVAL === 0
        ) {
          await validateQuizExists(quizId);
        }

        const question = await processRawQuestion(
          parsed,
          assignments,
          allGenerated.length,
          currentOrder,
          quizId,
          userData,
          quizData,
          options.onQuestion
        );

        if (question) {
          allGenerated.push(question);
          successCount++;
          logger.info(
            `Successfully created question ${currentOrder}/${totalQuestions} (Difficulty: ${question.difficultyLevel})`
          );
          currentOrder++;
        } else {
          failureCount++;
          logger.error(
            `Failed to create question ${currentOrder}/${totalQuestions}`
          );
        }

        return allGenerated.length < totalQuestions;
      },
      options.modelConfig,
      questionPrompts.BATCH_SYSTEM_MESSAGE
    );
  } catch (error) {
    logger.error(`Core generation failed: ${error}`);
    // We continue to recovery phase
  }

  // 4. Recovery Process
  // Keep retrying until target is reached, with a hard cap to avoid infinite loops.
  const MAX_RECOVERY_ATTEMPTS = Math.max(10, totalQuestions);
  let attempt = 0;

  while (allGenerated.length < totalQuestions) {
    attempt++;
    if (attempt > MAX_RECOVERY_ATTEMPTS) {
      logger.error(
        `Recovery aborted after ${MAX_RECOVERY_ATTEMPTS} attempts. Generated ${allGenerated.length}/${totalQuestions}.`
      );
      break;
    }

    const remainingCount = totalQuestions - allGenerated.length;
    const missingAssignments = assignments.slice(allGenerated.length);
    const missingDifficulties = missingAssignments.map(
      assignment => assignment.difficultyLevel
    );

    logger.info(
      `Recovery attempt ${attempt}/${MAX_RECOVERY_ATTEMPTS}: Regenerating ${remainingCount} missing questions with difficulties: ${missingDifficulties.join(', ')}`
    );

    // Prepare recovery prompt for missing items
    const recoveryBatchPrompt = await questionPrompts.getBatchPrompt(
      [] as any,
      missingDifficulties,
      remainingCount,
      sampleQuestionsSection,
      options.summary || '',
      {
        grade: quizData.metaData.grade,
        subject: quizData.metaData.subject,
        curriculum: quizData.metaData.curriculum,
        topic: quizData.details.topic,
      },
      options.summary ? undefined : quizData.resourceText,
      [...(options.existingQuestions || []), ...allGenerated]
    );

    try {
      await streamLLMBatchResponse(
        recoveryBatchPrompt,
        async parsed => {
          // Re-enforce limit during recovery
          if (allGenerated.length >= totalQuestions) {
            return false;
          }

          const question = await processRawQuestion(
            parsed,
            assignments,
            allGenerated.length,
            startOrder + allGenerated.length,
            quizId,
            userData,
            quizData,
            options.onQuestion
          );

          if (question) {
            allGenerated.push(question);
            successCount++;
            logger.info(
              `[RECOVERY] Successfully created question ${allGenerated.length}/${totalQuestions} (Difficulty: ${question.difficultyLevel})`
            );
          } else {
            failureCount++;
          }

          return allGenerated.length < totalQuestions;
        },
        options.modelConfig,
        questionPrompts.BATCH_SYSTEM_MESSAGE
      );
    } catch (recoveryError) {
      logger.error(`Recovery attempt ${attempt} failed: ${recoveryError}`);
    }
  }

  if (allGenerated.length < totalQuestions) {
    throw new Error(
      `Could not generate required number of valid questions. Generated ${allGenerated.length}/${totalQuestions} after ${attempt} recovery attempts.`
    );
  }

  // 5. Final Statistics Logging
  const finalQuestions = allGenerated;
  const actualCounts = {
    easy: finalQuestions.filter(q => q.difficultyLevel === 'easy').length,
    medium: finalQuestions.filter(q => q.difficultyLevel === 'medium').length,
    hard: finalQuestions.filter(q => q.difficultyLevel === 'hard').length,
  };

  const actualTotal = finalQuestions.length;
  const actualDistribution = {
    easy:
      actualTotal > 0 ? Math.round((actualCounts.easy / actualTotal) * 100) : 0,
    medium:
      actualTotal > 0
        ? Math.round((actualCounts.medium / actualTotal) * 100)
        : 0,
    hard:
      actualTotal > 0 ? Math.round((actualCounts.hard / actualTotal) * 100) : 0,
  };

  logger.info(`=== Question Generation Summary for Quiz: ${quizId} ===`);
  logger.info(`Total Questions Requested: ${totalQuestions}`);
  logger.info(`Successfully Generated: ${successCount}`);
  logger.info(`Failed to Generate: ${failureCount}`);
  logger.info(
    `Expected Difficulty Distribution: Easy: ${difficultyPercentage.easy}%, Medium: ${difficultyPercentage.medium}%, Hard: ${difficultyPercentage.hard}%`
  );
  logger.info(
    `Actual Difficulty Distribution:   Easy: ${actualDistribution.easy}%, Medium: ${actualDistribution.medium}%, Hard: ${actualDistribution.hard}%`
  );
  logger.info(
    `Actual Difficulty Counts:         Easy: ${actualCounts.easy}, Medium: ${actualCounts.medium}, Hard: ${actualCounts.hard}`
  );
  logger.info(`=======================================================`);

  return allGenerated;
}
