import {
  DifficultyDistribution,
  DifficultyLevel,
  PracticeQuestionAssignment,
  PracticePoolLevel,
} from './types.js';

/**
 * Calculates difficulty distribution counts based on total questions and percentages.
 */
export function calculateDifficultyCounts(
  totalQuestions: number,
  difficultyLevel: DifficultyDistribution
): Record<DifficultyLevel, number> {
  const easyCount = Math.round((totalQuestions * difficultyLevel.easy) / 100);
  const mediumCount = Math.round(
    (totalQuestions * difficultyLevel.medium) / 100
  );
  const hardCount = totalQuestions - easyCount - mediumCount;

  return {
    easy: easyCount,
    medium: mediumCount,
    hard: hardCount,
  };
}

/**
 * Creates and shuffles difficulty assignments for a batch of questions.
 */
export function getShuffledDifficultyAssignments(
  counts: Record<DifficultyLevel, number>
): DifficultyLevel[] {
  const assignments: DifficultyLevel[] = [
    ...Array(counts.easy).fill('easy'),
    ...Array(counts.medium).fill('medium'),
    ...Array(counts.hard).fill('hard'),
  ];

  // Fisher-Yates shuffle
  for (let i = assignments.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [assignments[i], assignments[j]] = [assignments[j], assignments[i]];
  }

  return assignments;
}

function shuffleArray<T>(items: T[]): T[] {
  const clone = [...items];
  for (let i = clone.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [clone[i], clone[j]] = [clone[j], clone[i]];
  }
  return clone;
}

export function buildPracticePoolAssignments(
  totalQuestions: number
): PracticeQuestionAssignment[] {
  const poolLevels: PracticePoolLevel[] = [1, 2, 3];
  const assignments: PracticeQuestionAssignment[] = [];
  const compositionByPool: Record<
    PracticePoolLevel,
    { easy: number; medium: number; hard: number }
  > = {
    1: { easy: 7, medium: 2, hard: 1 },
    2: { easy: 1, medium: 7, hard: 2 },
    3: { easy: 2, medium: 1, hard: 7 },
  };

  while (assignments.length < totalQuestions) {
    for (const poolLevel of poolLevels) {
      const composition = compositionByPool[poolLevel];
      const setAssignments: PracticeQuestionAssignment[] = [
        ...Array(composition.easy).fill({
          poolLevel,
          difficultyLevel: 'easy' as const,
        }),
        ...Array(composition.medium).fill({
          poolLevel,
          difficultyLevel: 'medium' as const,
        }),
        ...Array(composition.hard).fill({
          poolLevel,
          difficultyLevel: 'hard' as const,
        }),
      ];

      assignments.push(...shuffleArray(setAssignments));
      if (assignments.length >= totalQuestions) {
        break;
      }
    }
  }

  return assignments.slice(0, totalQuestions);
}

/**
 * Validates and fixes the answer format for different question types.
 */
export function validateAndFixAnswer(questionData: any): any {
  const { type, data } = questionData;

  if (!data) {
    throw new Error('Data is missing or invalid');
  }

  switch (type) {
    case 'fill_in_the_blanks': {
      if (!Array.isArray(data.sentence) || data.sentence.length === 0) {
        throw new Error(
          'fill_in_the_blanks requires a non-empty sentence array'
        );
      }
      if (
        !Array.isArray(data.blanks) ||
        data.blanks.length < 1 ||
        data.blanks.length > 2
      ) {
        throw new Error(
          'fill_in_the_blanks requires one or two blanks (min 1, max 2)'
        );
      }
      if (!Array.isArray(data.options) || data.options.length === 0) {
        throw new Error('fill_in_the_blanks requires at least one option');
      }

      const sentenceTokens = data.sentence as string[];

      (data.blanks as Array<{ id: string; correctWord: string }>).forEach(
        blank => {
          if (!sentenceTokens.includes(blank.id)) {
            throw new Error(
              `Blank id "${blank.id}" must appear in the sentence tokens`
            );
          }
          if (!data.options.includes(blank.correctWord)) {
            throw new Error(
              `Correct word "${blank.correctWord}" for blank "${blank.id}" must be present in options`
            );
          }
        }
      );

      return questionData;
    }

    case 'match_the_following': {
      if (!Array.isArray(data.leftColumn) || data.leftColumn.length !== 4) {
        throw new Error(
          'match_the_following requires exactly four options in leftColumn'
        );
      }
      if (!Array.isArray(data.rightColumn) || data.rightColumn.length !== 4) {
        throw new Error(
          'match_the_following requires exactly four options in rightColumn'
        );
      }
      if (data.leftColumn.length !== data.rightColumn.length) {
        throw new Error(
          'match_the_following leftColumn and rightColumn must have the same length'
        );
      }

      const leftIds = new Set(
        (data.leftColumn as Array<{ id: string }>).map(item => item.id)
      );
      const rightIds = new Set(
        (data.rightColumn as Array<{ id: string }>).map(item => item.id)
      );
      if (
        leftIds.size !== rightIds.size ||
        [...leftIds].some(id => !rightIds.has(id))
      ) {
        throw new Error(
          'match_the_following: leftColumn and rightColumn must contain the same set of ids (matching id = correct pair)'
        );
      }

      return questionData;
    }

    case 'true_or_false': {
      if (
        typeof data.question !== 'string' ||
        data.question.trim().length === 0
      ) {
        throw new Error('true_or_false requires a non-empty question string');
      }
      if (data.answer === undefined || data.answer === null) {
        throw new Error('true_or_false requires an answer (true or false)');
      }
      const normalized =
        data.answer === true ||
        data.answer === 'true' ||
        (typeof data.answer === 'string' &&
          data.answer.toLowerCase() === 'true');
      if (normalized) {
        data.answer = true;
      } else if (
        data.answer === false ||
        data.answer === 'false' ||
        (typeof data.answer === 'string' &&
          data.answer.toLowerCase() === 'false')
      ) {
        data.answer = false;
      } else {
        throw new Error(
          'true_or_false answer must be boolean true/false or string "true"/"false"'
        );
      }
      return questionData;
    }

    case 'mcq-single-select':
      if (!Array.isArray(data.options)) {
        throw new Error('Single select options must be an array');
      }
      if (data.options.length < 2 || data.options.length > 4) {
        throw new Error('Single select questions must have 2 to 4 options');
      }
      if (!data.answer) {
        throw new Error('Answer field is missing or data is invalid');
      }
      if (typeof data.answer !== 'string') {
        if (Array.isArray(data.answer) && data.answer.length > 0) {
          data.answer = data.answer[0];
        } else {
          throw new Error('Single select answer must be a string');
        }
      }
      if (!data.options || !data.options.includes(data.answer)) {
        throw new Error(`Answer "${data.answer}" not found in options`);
      }
      break;

    case 'mcq-multiple-select':
      if (!Array.isArray(data.options)) {
        throw new Error('Multiple select options must be an array');
      }
      if (data.options.length < 2 || data.options.length > 4) {
        throw new Error('Multiple select questions must have 2 to 4 options');
      }
      if (!data.answer) {
        throw new Error('Answer field is missing or data is invalid');
      }
      if (!Array.isArray(data.answer)) {
        if (typeof data.answer === 'string') {
          data.answer = [data.answer];
        } else {
          throw new Error('Multiple select answer must be an array');
        }
      }
      if (
        !data.options ||
        !data.answer.every((ans: string) => data.options.includes(ans))
      ) {
        throw new Error('One or more answers not found in options');
      }
      break;

    case 'slider':
      if (!data.answer) {
        throw new Error('Answer field is missing or data is invalid');
      }
      if (typeof data.answer === 'string') {
        const parsed = parseFloat(data.answer);
        if (isNaN(parsed)) {
          throw new Error('Slider answer must be a valid number');
        }
        data.answer = parsed;
      }
      if (typeof data.answer !== 'number') {
        throw new Error('Slider answer must be a number');
      }
      if (data.answer < data.minimum || data.answer > data.maximum) {
        throw new Error(
          `Answer ${data.answer} is outside range ${data.minimum}-${data.maximum}`
        );
      }
      break;

    default:
      // Unknown types are allowed to pass but might cause issues downstream
      break;
  }

  return questionData;
}
