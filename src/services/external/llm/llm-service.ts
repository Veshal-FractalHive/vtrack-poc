import logger from '../../../config/logger.js';
import { createLLM } from './llmFactory.js';
import { LLMConfig, LLMProvider } from './model.js';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';

const DEFAULT_CONFIG: LLMConfig = {
  provider: LLMProvider.OPENAI,
  model: 'gpt-5',
};

/**
 * Cleans LLM response by removing markdown code blocks if present
 */
function cleanLLMResponse(response: string): string {
  let cleaned = response.trim();

  // Remove markdown code blocks (```json ... ``` or ``` ... ```)
  if (cleaned.startsWith('```')) {
    // Find the first newline after ```
    const firstNewline = cleaned.indexOf('\n');
    if (firstNewline !== -1) {
      // Remove the opening ``` and language identifier
      cleaned = cleaned.substring(firstNewline + 1);
    } else {
      // No newline, just remove ```
      cleaned = cleaned.substring(3);
    }

    // Remove closing ``` if present
    if (cleaned.endsWith('```')) {
      cleaned = cleaned.substring(0, cleaned.length - 3);
    }
    cleaned = cleaned.trim();
  }

  return cleaned;
}

/**
 * Non-streaming LLM response for single question generation
 * Uses LangChain's invoke method to get complete response
 * Handles retries and rate limits automatically via LangChain configuration
 */
export async function getLLMResponse(
  prompt: string,
  config?: Partial<LLMConfig>,
  systemMessage?: string
): Promise<string> {
  const mergedConfig: LLMConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };
  const llm = createLLM(mergedConfig);
  const messages = systemMessage
    ? [new SystemMessage(systemMessage), new HumanMessage(prompt)]
    : [new HumanMessage(prompt)];
  const response = await llm.invoke(messages);

  const rawContent = response.content.toString();
  return cleanLLMResponse(rawContent);
}

/**
 * Streaming response
 */
async function streamLLMResponse(
  prompt: string,
  onToken: (token: string) => void | boolean,
  config?: Partial<LLMConfig>,
  systemMessage?: string
): Promise<void> {
  const mergedConfig: LLMConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };
  const llm = createLLM({
    ...mergedConfig,
    // streaming is inferred by LangChain automatically
  });

  const messages = systemMessage
    ? [new SystemMessage(systemMessage), new HumanMessage(prompt)]
    : [new HumanMessage(prompt)];
  const stream = await llm.stream(messages);

  for await (const chunk of stream) {
    if (chunk.content) {
      const shouldContinue = onToken(chunk.content.toString());
      if (shouldContinue === false) {
        break;
      }
    }
  }
}

/**
 * Streaming batch response for question generation
 * Streams tokens and attempts to parse complete questions as they arrive
 * Calls onQuestion for each complete question parsed
 * Note: onQuestion can be async and will be awaited to ensure database operations complete
 */
export async function streamLLMBatchResponse(
  prompt: string,
  onQuestion: (question: any) => void | Promise<void | boolean> | boolean,
  config?: Partial<LLMConfig>,
  systemMessage?: string
): Promise<string> {
  let accumulatedContent = '';
  const processedQuestionHashes = new Set<string>();
  const questionQueue: any[] = [];
  let queueProcessor: Promise<void> | null = null;
  let terminationSignaled = false;

  // Process questions from the queue sequentially to avoid race conditions
  const processQuestionQueue = async (): Promise<void> => {
    while (questionQueue.length > 0 && !terminationSignaled) {
      const question = questionQueue.shift();
      if (question) {
        try {
          const result = onQuestion(question);
          if (result instanceof Promise) {
            const shouldContinue = await result;
            if (shouldContinue === false) {
              terminationSignaled = true;
            }
          } else if (result === false) {
            terminationSignaled = true;
          }
        } catch (error) {
          logger.error(`Error processing question: ${error}`);
        }
      }
    }
  };

  // Start queue processor if not already running
  const ensureQueueProcessor = () => {
    if (!queueProcessor) {
      queueProcessor = (async () => {
        await processQuestionQueue();
        // After processing, check if new items were added and process them
        while (questionQueue.length > 0) {
          await processQuestionQueue();
        }
      })().finally(() => {
        queueProcessor = null;
      });
    }
    return queueProcessor;
  };

  await streamLLMResponse(
    prompt,
    (token: string) => {
      if (terminationSignaled) return false;
      accumulatedContent += token;
      // Parse incrementally and queue questions for processing
      const newQuestions = parseQuestionsIncremental(
        accumulatedContent,
        processedQuestionHashes
      );
      if (newQuestions.length > 0) {
        questionQueue.push(...newQuestions);
        // Ensure queue processor is running
        ensureQueueProcessor();
      }
      return !terminationSignaled;
    },
    config,
    systemMessage
  );

  // Wait for queue to finish processing after streaming completes
  if (queueProcessor) {
    await queueProcessor;
  }
  // Process any remaining items that might have been added
  while (questionQueue.length > 0) {
    await processQuestionQueue();
  }

  // Final parse to catch any questions we might have missed, only if not already terminated
  if (!terminationSignaled) {
    try {
      const cleanedContent = cleanLLMResponse(accumulatedContent);
      const batchData = JSON.parse(cleanedContent);
      if (batchData.questions && Array.isArray(batchData.questions)) {
        for (const question of batchData.questions) {
          if (terminationSignaled) break;
          if (
            question &&
            question.type &&
            question.difficultyLevel &&
            question.data
          ) {
            const questionHash = JSON.stringify(question);
            if (!processedQuestionHashes.has(questionHash)) {
              processedQuestionHashes.add(questionHash);
              const result = onQuestion(question);
              if (result instanceof Promise) {
                const shouldContinue = await result;
                if (shouldContinue === false) terminationSignaled = true;
              } else if (result === false) {
                terminationSignaled = true;
              }
            }
          }
        }
      }
    } catch (e) {
      // If final parse fails, that's okay
    }
  }

  return cleanLLMResponse(accumulatedContent);
}

/**
 * Incrementally parses questions from accumulating JSON content
 * Tracks JSON structure to detect complete question objects
 * Returns an array of newly parsed questions (not yet processed)
 */
function parseQuestionsIncremental(
  content: string,
  processedHashes: Set<string>
): any[] {
  const newQuestions: any[] = [];

  try {
    // Find the start of the questions array
    const questionsIndex = content.indexOf('"questions"');
    if (questionsIndex === -1) {
      return newQuestions; // Haven't reached questions array yet
    }

    // Find the opening bracket of the array
    const arrayStart = content.indexOf('[', questionsIndex);
    if (arrayStart === -1) {
      return newQuestions; // Array hasn't started yet
    }

    // Extract content from array start
    const arrayContent = content.substring(arrayStart + 1);

    // Track JSON structure to find complete objects
    let braceDepth = 0;
    let inString = false;
    let escapeNext = false;
    let objectStart = -1;
    let lastProcessedEnd = 0;

    for (let i = 0; i < arrayContent.length; i++) {
      const char = arrayContent[i];

      // Handle escape sequences
      if (escapeNext) {
        escapeNext = false;
        continue;
      }

      if (char === '\\') {
        escapeNext = true;
        continue;
      }

      // Track string boundaries
      if (char === '"' && !escapeNext) {
        inString = !inString;
        continue;
      }

      // Skip everything inside strings
      if (inString) {
        continue;
      }

      // Track object boundaries
      if (char === '{') {
        if (braceDepth === 0) {
          objectStart = i;
        }
        braceDepth++;
      } else if (char === '}') {
        braceDepth--;

        // When we close back to depth 0, we have a complete object
        if (braceDepth === 0 && objectStart !== -1) {
          const objectEnd = i + 1;

          // Only process if this is new content (after last processed position)
          if (objectEnd > lastProcessedEnd) {
            const objectStr = arrayContent.substring(objectStart, objectEnd);

            try {
              const parsed = JSON.parse(objectStr);

              // Validate it's a complete question object
              if (
                parsed &&
                parsed.type &&
                parsed.difficultyLevel &&
                parsed.data
              ) {
                const questionHash = JSON.stringify(parsed);

                // Only process if we haven't seen this question before
                if (!processedHashes.has(questionHash)) {
                  processedHashes.add(questionHash);
                  newQuestions.push(parsed);
                  lastProcessedEnd = objectEnd;
                }
              }
            } catch (e) {
              // Not valid JSON yet, continue accumulating
            }
          }

          objectStart = -1;
        }
      }
    }
  } catch (e) {
    // Continue accumulating, will try again on next token
  }

  return newQuestions;
}
