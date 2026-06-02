import Handlebars from 'handlebars';
import logger from '../../config/logger.js';
import SystemPrompts from '../../models/db/system-prompts-model.js';
import { SystemPromptsType } from '../../utils/constants/message-template.js';
import { AppError } from '../../utils/AppError.js';
import * as MODULE_CONSTANTS from './constants.js';
import { CombinedContent } from './types.js';

export const BATCH_SYSTEM_MESSAGE =
  'You are an expert at generating educational questions. Respond with ONLY valid JSON containing an array of questions. ' +
  'CRITICAL FORMAT REQUIREMENTS:\n' +
  '1. Your response MUST be a JSON object with a "questions" array containing all questions\n' +
  '2. Each question in the array must have: "type", "difficultyLevel", "data", and "bloomsTaxonomy" fields\n' +
  '3. "bloomsTaxonomy" MUST be an array of one or more strings from Bloom\'s Taxonomy (2001): Remember, Understand, Apply, Analyze, Evaluate, Create. Multiple tags allowed (e.g. ["Understand", "Apply"]).\n' +
  '4. For "mcq-single-select": options MUST contain 2 to 4 items only, and answer MUST be a STRING that EXACTLY matches one option from the options array\n' +
  '5. For "mcq-multiple-select": options MUST contain 2 to 4 items only, and answer MUST be an ARRAY of STRINGS that EXACTLY match options from the options array\n' +
  '6. For "slider": answer MUST be a NUMBER (not string) within the minimum-maximum range\n' +
  '7. For "fill_in_the_blanks": data MUST include "title", "instructions", "sentence" (array of tokens where blank ids like "blank1" appear as separate tokens), "blanks" (array of { id, correctWord }, 1 or 2 blanks allowed), and "options". Do NOT include an "answer" field. Optional "explanation" (concept explanation for the student).\n' +
  '8. For "match_the_following": data MUST include "title", "instructions", "leftColumn" (array of { id, text }, exactly 4 items), and "rightColumn" (array of { id, text }, exactly 4 items). Matching id = correct pair. Do NOT include an "answer" field. Do NOT add _id to items. Each leftColumn/rightColumn text MUST be at most 10 characters (spaces are allowed). Optional "explanation" (concept explanation for the student).\n' +
  '9. For "true_or_false": data MUST include "question" (a single statement) and "answer" (boolean true or false, or string "true"/"false"). No options array. Optional "explanation".\n' +
  'EXAMPLE FORMAT (MCQ):\n' +
  '{\n' +
  '  "questions": [\n' +
  '    {\n' +
  '      "type": "mcq-single-select",\n' +
  '      "difficultyLevel": "easy",\n' +
  '      "bloomsTaxonomy": ["Understand", "Apply"],\n' +
  '      "data": {\n' +
  '        "question": "...",\n' +
  '        "options": ["Option A", "Option B", "Option C", "Option D"],\n' +
  '        "answer": "Option A",\n' +
  '        "explanation": "..."\n' +
  '      }\n' +
  '    },\n' +
  '    ...\n' +
  '  ]\n' +
  '}\n' +
  'EXAMPLE FORMAT (fill_in_the_blanks):\n' +
  '{\n' +
  '  "type": "fill_in_the_blanks",\n' +
  '  "difficultyLevel": "easy",\n' +
  '  "bloomsTaxonomy": ["Understand"],\n' +
  '  "data": {\n' +
  '    "title": "The Cat on the Mat",\n' +
  '    "instructions": "Drag and drop the correct words into the blanks to complete the sentence.",\n' +
  '    "sentence": ["The", "blank1", "is", "sitting", "on", "the", "blank2", "."],\n' +
  '    "blanks": [\n' +
  '      { "id": "blank1", "correctWord": "cat" },\n' +
  '      { "id": "blank2", "correctWord": "mat" }\n' +
  '    ],\n' +
  '    "options": ["cat", "dog", "mat", "hat"],\n' +
  '    "explanation": "The sentence describes where a cat is sitting; the correct words complete the picture."\n' +
  '  }\n' +
  '}\n' +
  'EXAMPLE FORMAT (match_the_following):\n' +
  '{\n' +
  '  "type": "match_the_following",\n' +
  '  "difficultyLevel": "easy",\n' +
  '  "bloomsTaxonomy": ["Understand"],\n' +
  '  "data": {\n' +
  '    "title": "Match Fraction Words to Numbers",\n' +
  '    "instructions": "Drag the fraction word from the left and drop it on its correct numerical representation on the right.",\n' +
  '    "leftColumn": [\n' +
  '      { "id": "1", "text": "One-half" },\n' +
  '      { "id": "2", "text": "One-third" },\n' +
  '      { "id": "3", "text": "One-fourth" },\n' +
  '      { "id": "4", "text": "One-fifth" }\n' +
  '    ],\n' +
  '    "rightColumn": [\n' +
  '      { "id": "1", "text": "1/2" },\n' +
  '      { "id": "2", "text": "1/3" },\n' +
  '      { "id": "3", "text": "1/4" },\n' +
  '      { "id": "4", "text": "1/5" }\n' +
  '    ],\n' +
  '    "explanation": "Each fraction word matches its numerical form: one-half is 1/2, one-third is 1/3, and so on."\n' +
  '  }\n' +
  '}\n' +
  'EXAMPLE FORMAT (true_or_false):\n' +
  '{\n' +
  '  "type": "true_or_false",\n' +
  '  "difficultyLevel": "easy",\n' +
  '  "bloomsTaxonomy": ["Remember"],\n' +
  '  "data": {\n' +
  '    "question": "The Earth is the third planet from the Sun.",\n' +
  '    "answer": true,\n' +
  '    "explanation": "Earth is the third planet in our solar system."\n' +
  '  }\n' +
  '}\n' +
  'Generate UNIQUE questions, never duplicate questions within the batch. ' +
  'Your JSON response must be complete and valid - missing or incorrectly formatted answer fields will cause errors.';

export const SINGLE_SYSTEM_MESSAGE =
  'You are an expert at generating educational questions. Respond with ONLY valid JSON. ' +
  'CRITICAL FORMAT REQUIREMENTS:\n' +
  '1. Include "bloomsTaxonomy": an array of one or more strings from Bloom\'s Taxonomy (2001): Remember, Understand, Apply, Analyze, Evaluate, Create (e.g. ["Understand"]).\n' +
  '2. For "mcq-single-select": options MUST contain 2 to 4 items only, and answer MUST be a STRING that EXACTLY matches one option from the options array\n' +
  '3. For "mcq-multiple-select": options MUST contain 2 to 4 items only, and answer MUST be an ARRAY of STRINGS that EXACTLY match options from the options array\n' +
  '4. For "slider": answer MUST be a NUMBER (not string) within the minimum-maximum range\n' +
  '5. For "fill_in_the_blanks": data MUST include "title", "instructions", "sentence", "blanks" (1 or 2 items), and "options". Do NOT include an "answer" field. Optional "explanation" for student concept understanding.\n' +
  '6. For "match_the_following": data MUST include "title", "instructions", "leftColumn" (exactly 4 items), and "rightColumn" (exactly 4 items). Matching id = correct pair. Do NOT include an "answer" field. Do NOT add _id to items. Each leftColumn/rightColumn text MUST be at most 10 characters (spaces are allowed). Optional "explanation" for student concept understanding.\n' +
  '7. For "true_or_false": data MUST include "question" (statement) and "answer" (true or false). Example: "data": { "question": "...", "answer": true, "explanation": "..." }\n' +
  'EXAMPLE FORMATS:\n' +
  '- bloomsTaxonomy: "bloomsTaxonomy": ["Apply"]\n' +
  '- Single select: "answer": "Paris" (if "Paris" is in options)\n' +
  '- Multiple select: "answer": ["Red", "Blue"] (if both are in options)\n' +
  '- Slider: "answer": 42 (as a number, not "42")\n' +
  'Generate UNIQUE questions, never duplicate previous questions. ' +
  'Your JSON response must be complete and valid - missing or incorrectly formatted answer field will cause errors.';

/**
 * Renders a single question generation prompt
 */
export async function getPrompt(
  questionTypeFormat: any,
  targetDifficulty: string,
  sampleQuestionsSection: string,
  summary: string,
  quizMetadata: any,
  resourceText?: string | null
): Promise<string> {
  const gradeConfig = quizMetadata?.grade
    ? Object.values(MODULE_CONSTANTS.GRADES).find(
        g =>
          g.name === quizMetadata.grade ||
          g.displayName.includes(quizMetadata.grade || '')
      )
    : null;

  const subjectConfig = quizMetadata?.subject
    ? Object.values(MODULE_CONSTANTS.SUBJECTS).find(
        s => s.name === quizMetadata.subject
      )
    : null;

  const curriculumConfig = quizMetadata?.curriculum
    ? Object.values(MODULE_CONSTANTS.CURRICULA).find(
        c => c.name === quizMetadata.curriculum
      )
    : null;

  const difficultyConfig = (MODULE_CONSTANTS.DIFFICULTY_LEVELS_CONFIG as any)[
    targetDifficulty.toUpperCase()
  ];

  return renderSystemPrompt(SystemPromptsType.QUESTION_CREATION_PROMPT, {
    questionTypeDescription: questionTypeFormat.description,
    targetDifficulty,
    questionData: JSON.stringify(questionTypeFormat.exampleFormat, null, 2),
    sampleQuestionsSection,
    grade: quizMetadata.grade,
    subject: quizMetadata.subject,
    curriculum: quizMetadata.curriculum,
    topic: quizMetadata.topic,
    questionType: questionTypeFormat.type,
    summaryContent: summary,
    gradeConfig: gradeConfig ? JSON.stringify(gradeConfig, null, 2) : undefined,
    subjectConfig: subjectConfig
      ? JSON.stringify(subjectConfig, null, 2)
      : undefined,
    curriculumConfig: curriculumConfig
      ? JSON.stringify(curriculumConfig, null, 2)
      : undefined,
    difficultyConfig: difficultyConfig
      ? JSON.stringify(difficultyConfig, null, 2)
      : undefined,
    questionTypes: JSON.stringify(
      MODULE_CONSTANTS.QUESTION_TYPES_CONFIG,
      null,
      2
    ),
    allGrades: JSON.stringify(MODULE_CONSTANTS.GRADES, null, 2),
    allSubjects: JSON.stringify(MODULE_CONSTANTS.SUBJECTS, null, 2),
    allCurricula: JSON.stringify(MODULE_CONSTANTS.CURRICULA, null, 2),
    allDifficultyLevels: JSON.stringify(
      MODULE_CONSTANTS.DIFFICULTY_LEVELS_CONFIG,
      null,
      2
    ),
    bloomsTaxonomyLevels: JSON.stringify(
      MODULE_CONSTANTS.BLOOM_TAXONOMY_LEVELS,
      null,
      2
    ),
    bloomsTaxonomyConfig: JSON.stringify(
      MODULE_CONSTANTS.BLOOM_TAXONOMY_CONFIG,
      null,
      2
    ),
  });
}

/**
 * Renders a prompt for regenerating a single question
 */
export async function getQuestionRegenerationPrompt(
  questionData: any
): Promise<string> {
  return renderSystemPrompt(SystemPromptsType.QUESTION_REGENERATION_PROMPT, {
    questionData: JSON.stringify(questionData, null, 2),
    bloomsTaxonomyLevels: JSON.stringify(
      MODULE_CONSTANTS.BLOOM_TAXONOMY_LEVELS,
      null,
      2
    ),
  });
}

/**
 * Renders the sample questions section
 */
export async function getSampleQuestionSectionForCreatePrompt(
  sampleQuestions: any[]
): Promise<string> {
  return renderSystemPrompt(SystemPromptsType.SAMPLE_QUESTIONS_SECTION, {
    sampleQuestions: JSON.stringify(sampleQuestions, null, 2),
  });
}

/**
 * Renders a batch question generation prompt
 */
export async function getBatchPrompt(
  questionTypes: any[],
  difficultyAssignments: string[],
  totalQuestions: number,
  sampleQuestionsSection: string,
  summary: string,
  quizMetadata: any,
  resourceText?: string | null,
  existingQuestions?: any[]
): Promise<string> {
  const gradeConfig = quizMetadata?.grade
    ? Object.values(MODULE_CONSTANTS.GRADES).find(
        (g: any) =>
          g.name === quizMetadata.grade ||
          g.displayName.includes(quizMetadata.grade || '')
      )
    : null;

  const subjectConfig = quizMetadata?.subject
    ? Object.values(MODULE_CONSTANTS.SUBJECTS).find(
        (s: any) => s.name === quizMetadata.subject
      )
    : null;

  const curriculumConfig = quizMetadata?.curriculum
    ? Object.values(MODULE_CONSTANTS.CURRICULA).find(
        (c: any) => c.name === quizMetadata.curriculum
      )
    : null;

  // Create question specifications array
  const questionSpecs = difficultyAssignments.map((difficulty, index) => {
    const availableTypes =
      questionTypes && questionTypes.length > 0
        ? questionTypes
        : (MODULE_CONSTANTS.QUESTION_TYPES_CONFIG as any);
    const questionType = availableTypes[index % availableTypes.length];
    return {
      order: index + 1,
      type: questionType.type,
      difficulty,
      description: questionType.description,
    };
  });

  logger.info(
    `Batch question type specs: ${JSON.stringify(questionSpecs, null, 2)}`
  );

  const hasFillInTheBlanks = questionSpecs.some(
    (s: { type: string }) => s.type === 'fill_in_the_blanks'
  );

  const hasMatchTheFollowing = questionSpecs.some(
    (s: { type: string }) => s.type === 'match_the_following'
  );

  const hasTrueOrFalse = questionSpecs.some(
    (s: { type: string }) => s.type === 'true_or_false'
  );

  let prompt = await renderSystemPrompt(
    SystemPromptsType.QUESTION_CREATION_PROMPT,
    {
      questionTypeDescription: `Generate ${totalQuestions} questions with the following specifications`,
      targetDifficulty: 'medium',
      questionData: JSON.stringify(
        {
          questions: questionSpecs.map(spec => ({
            type: spec.type,
            difficultyLevel: spec.difficulty,
            exampleFormat:
              questionTypes.find(qt => qt.type === spec.type)?.exampleFormat ||
              (MODULE_CONSTANTS.QUESTION_TYPES_CONFIG as any).find(
                (qt: any) => qt.type === spec.type
              )?.exampleFormat,
          })),
        },
        null,
        2
      ),
      questionType: 'batch',
      sampleQuestionsSection,
      grade: quizMetadata.grade,
      subject: quizMetadata.subject,
      curriculum: quizMetadata.curriculum,
      topic: quizMetadata.topic,
      summaryContent: summary,
      gradeConfig: gradeConfig
        ? JSON.stringify(gradeConfig, null, 2)
        : undefined,
      subjectConfig: subjectConfig
        ? JSON.stringify(subjectConfig, null, 2)
        : undefined,
      curriculumConfig: curriculumConfig
        ? JSON.stringify(curriculumConfig, null, 2)
        : undefined,
      questionTypes: JSON.stringify(
        MODULE_CONSTANTS.QUESTION_TYPES_CONFIG,
        null,
        2
      ),
      allGrades: JSON.stringify(MODULE_CONSTANTS.GRADES, null, 2),
      allSubjects: JSON.stringify(MODULE_CONSTANTS.SUBJECTS, null, 2),
      allCurricula: JSON.stringify(MODULE_CONSTANTS.CURRICULA, null, 2),
      allDifficultyLevels: JSON.stringify(
        MODULE_CONSTANTS.DIFFICULTY_LEVELS_CONFIG,
        null,
        2
      ),
      bloomsTaxonomyLevels: JSON.stringify(
        MODULE_CONSTANTS.BLOOM_TAXONOMY_LEVELS,
        null,
        2
      ),
      bloomsTaxonomyConfig: JSON.stringify(
        MODULE_CONSTANTS.BLOOM_TAXONOMY_CONFIG,
        null,
        2
      ),
      totalQuestions: totalQuestions.toString(),
      questionSpecifications: JSON.stringify(questionSpecs, null, 2),
      existingQuestionsSection:
        existingQuestions && existingQuestions.length > 0
          ? JSON.stringify(
              existingQuestions.map(q => ({
                type: q.type,
                difficultyLevel: q.difficultyLevel,
                bloomsTaxonomy: q.bloomsTaxonomy ?? [],
                question: q.question?.question,
              })),
              null,
              2
            )
          : '',
    },
    true
  );

  if (hasFillInTheBlanks) {
    const fillInTheBlanksExample = {
      type: 'fill_in_the_blanks',
      difficultyLevel: 'easy',
      bloomsTaxonomy: ['Understand'],
      data: {
        title: 'The Cat on the Mat',
        instructions:
          'Drag and drop the correct words into the blanks to complete the sentence.',
        sentence: [
          'The',
          'blank1',
          'is',
          'sitting',
          'on',
          'the',
          'blank2',
          '.',
        ],
        blanks: [
          { id: 'blank1', correctWord: 'cat' },
          { id: 'blank2', correctWord: 'mat' },
        ],
        options: ['cat', 'dog', 'mat', 'hat'],
        explanation:
          'The sentence describes where a cat is sitting; the correct words complete the picture.',
      },
    };
    prompt += `

## FILL IN THE BLANKS QUESTIONS (REQUIRED IN THIS BATCH)

Some questions in this batch MUST have "type": "fill_in_the_blanks". The question specifications above list which positions require this type.

For fill_in_the_blanks you MUST use this exact structure. Do NOT use "question" or "answer". Use "title", "instructions", "sentence", "blanks", "options". Use 1 or 2 blanks (minimum 1, maximum 2). Include optional "explanation" (concept explanation for the student) when helpful.

**Exact format for fill_in_the_blanks:**
\`\`\`json
${JSON.stringify(fillInTheBlanksExample, null, 2)}
\`\`\`

**Rules:**
- "sentence" must be an array of strings. Where a blank appears, use the blank id as a separate element (e.g. "blank1", "blank2"). Do NOT use __blank1__ or similar.
- "blanks" must have 1 or 2 items. Every id in "blanks" must appear as an element in "sentence".
- Every "correctWord" in "blanks" must appear in "options".
- Do NOT include an "answer" field for fill_in_the_blanks.
- Optional "explanation": short concept explanation to help the student understand the question.

**For this batch, allowed "type" values are:** "mcq-single-select", "mcq-multiple-select", "slider", "fill_in_the_blanks". Use the type requested for each question in the specifications.
`;
    logger.info(
      'Batch prompt appended with fill_in_the_blanks instructions (required for this batch)'
    );
  }

  if (hasMatchTheFollowing) {
    const matchTheFollowingExample = {
      type: 'match_the_following',
      difficultyLevel: 'easy',
      bloomsTaxonomy: ['Understand'],
      data: {
        title: 'Match Fraction Words to Numbers',
        instructions:
          'Drag the fraction word from the left and drop it on its correct numerical representation on the right.',
        leftColumn: [
          { id: '1', text: 'One-half' },
          { id: '2', text: 'One-third' },
          { id: '3', text: 'One-fourth' },
          { id: '4', text: 'One-fifth' },
        ],
        rightColumn: [
          { id: '1', text: '1/2' },
          { id: '2', text: '1/3' },
          { id: '3', text: '1/4' },
          { id: '4', text: '1/5' },
        ],
        explanation:
          'Each fraction word matches its numerical form: one-half is 1/2, one-third is 1/3, and so on.',
      },
    };
    prompt += `

## MATCH THE FOLLOWING QUESTIONS (REQUIRED IN THIS BATCH)

Some questions in this batch MUST have "type": "match_the_following". The question specifications above list which positions require this type.

For match_the_following you MUST use this exact structure. Do NOT use "question" or "answer". Use "title", "instructions", "leftColumn", and "rightColumn". Exactly 4 options required. Do NOT add _id to items. Include optional "explanation" (concept explanation for the student) when helpful.

**Exact format for match_the_following:**
\`\`\`json
${JSON.stringify(matchTheFollowingExample, null, 2)}
\`\`\`

**Rules:**
- "leftColumn" = array of { id, text } (left-side items). "rightColumn" = array of { id, text } (right-side items). Exactly 4 items in each.
- Matching id in left and right = correct pair. Frontend may shuffle right column for display.
- leftColumn and rightColumn must have the same length and the same set of ids.
- Every text value in leftColumn and rightColumn must be at most 10 characters (spaces are allowed, e.g., "One Of Two").
- Do NOT include an "answer" field for match_the_following.
- Optional "explanation": short concept explanation to help the student understand the question.

**For this batch, allowed "type" values are:** "mcq-single-select", "mcq-multiple-select", "slider", "fill_in_the_blanks", "match_the_following". Use the type requested for each question in the specifications.
`;
    logger.info(
      'Batch prompt appended with match_the_following instructions (required for this batch)'
    );
  }

  if (hasTrueOrFalse) {
    const trueOrFalseExample = {
      type: 'true_or_false',
      difficultyLevel: 'easy',
      bloomsTaxonomy: ['Remember'],
      data: {
        question: 'The Earth is the third planet from the Sun.',
        answer: true,
        explanation: 'Earth is the third planet in our solar system.',
      },
    };
    prompt += `

## TRUE OR FALSE QUESTIONS (REQUIRED IN THIS BATCH)

Some questions in this batch MUST have "type": "true_or_false". The question specifications above list which positions require this type.

For true_or_false you MUST use this exact structure: "question" (a single statement) and "answer" (boolean true or false). No options array. Optional "explanation".

**Exact format for true_or_false:**
\`\`\`json
${JSON.stringify(trueOrFalseExample, null, 2)}
\`\`\`

**Rules:**
- "question" = a clear statement (string). "answer" = true or false (boolean or string "true"/"false").
- Do NOT include an "options" array for true_or_false.

**For this batch, allowed "type" values are:** "mcq-single-select", "mcq-multiple-select", "slider", "fill_in_the_blanks", "match_the_following", "true_or_false". Use the type requested for each question in the specifications.
`;
    logger.info(
      'Batch prompt appended with true_or_false instructions (required for this batch)'
    );
  }

  return prompt;
}

/**
 * Internal helper to render prompts from DB templates
 */
async function renderSystemPrompt(
  name: string,
  context: any,
  isBatch: boolean = false
): Promise<string> {
  const promptDoc = await SystemPrompts.findOne({ name });
  if (!promptDoc) {
    throw new AppError(`System prompt "${name}" not found`, 404);
  }

  try {
    let promptText = promptDoc.prompt;

    if (isBatch && context.totalQuestions) {
      let batchInstruction = `\n## BATCH GENERATION REQUEST\n\nYou are being asked to generate ${context.totalQuestions} questions in a SINGLE response. This is NOT a request for one question - you must generate ALL ${context.totalQuestions} questions at once.\n\nYour response MUST be a JSON object with this exact structure:\n\`\`\`json\n{\n  "questions": [\n    // Array of ${context.totalQuestions} question objects\n  ]\n}\n\`\`\`\n\nEach question object must include: "type", "difficultyLevel", "data", and "bloomsTaxonomy". "bloomsTaxonomy" must be an array of one or more of: Remember, Understand, Apply, Analyze, Evaluate, Create (Bloom's Taxonomy 2001). Generate ALL questions now, not one at a time.\n\n`;

      if (
        context.existingQuestionsSection &&
        String(context.existingQuestionsSection).trim()
      ) {
        batchInstruction += `## ALREADY GENERATED QUESTIONS (do not duplicate)\n\nThe following questions have already been generated. Generate completely different questions (different wording, scenarios, and answers):\n\`\`\`json\n${context.existingQuestionsSection}\n\`\`\`\n\n`;
      }

      batchInstruction += `---\n\n`;
      promptText = batchInstruction + promptText;
    }

    const template = Handlebars.compile(promptText, { noEscape: true });
    return template(context);
  } catch (error: any) {
    logger.error(`Handlebars template error for "${name}": ${error.message}`);
    throw new AppError(
      `Failed to render prompt template: ${error.message}`,
      500
    );
  }
}
