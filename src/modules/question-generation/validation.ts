import z from 'zod';
import { BLOOM_TAXONOMY_LEVELS, QUESTION_TYPES } from './constants.js';

/** When the model omits or sends invalid Bloom tags, infer from difficulty (2001 taxonomy). */
const DEFAULT_BLOOMS_BY_DIFFICULTY: Record<string, readonly string[]> = {
  easy: ['Remember', 'Understand'],
  medium: ['Understand', 'Apply'],
  hard: ['Apply', 'Analyze'],
};

function resolveBloomsTaxonomyForGeneratedQuestion(
  raw: unknown,
  difficultyLevel: string
): string[] {
  const allowed = BLOOM_TAXONOMY_LEVELS as readonly string[];
  const normalized: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'string') {
        continue;
      }
      const trimmed = item.trim();
      const match = allowed.find(
        a => a.toLowerCase() === trimmed.toLowerCase()
      );
      if (match && !normalized.includes(match)) {
        normalized.push(match);
      }
    }
  }
  if (normalized.length > 0) {
    return normalized;
  }
  const d = difficultyLevel.toLowerCase();
  const fallback = DEFAULT_BLOOMS_BY_DIFFICULTY[d];
  if (fallback) {
    return [...fallback];
  }
  return ['Understand'];
}

export const regenerateQuestionSchema = z.object({
  type: z.string().min(1, 'Type is required'),
  difficultyLevel: z.string().min(1, 'Difficulty level is required'),
  content: z.string().min(1, 'Content is required'),
  sampleQuestionsSection: z
    .string()
    .min(1, 'Sample questions section is required'),
});

const baseQuestionObject = {
  question: z
    .string()
    .refine(v => v.trim().length > 0, {
      message: 'Question is required',
    })
    .max(1000, 'Question must be less than 1000 characters'),
  image: z.string().nullable().default(null),
  explanation: z.string().min(1, 'Explanation is required'),
};

const sliderQuestionObject = z.object({
  ...baseQuestionObject,
  options: z.array(z.string()).length(0).optional(),
  minimum: z.coerce.number().min(0, 'Minimum value is required'),
  maximum: z.coerce
    .number()
    .min(
      0,
      'Maximum value is required for slider questions and must be greater than minimum'
    ),
  answer: z.coerce.number().nullable().optional(),
});

const singleSelectQuestionObject = z.object({
  ...baseQuestionObject,
  options: z
    .array(z.string())
    .min(2, 'At least 2 options are required')
    .max(4, 'Maximum 4 options are allowed'),
  answer: z.string().min(1, 'Answer is required'),
});

const multipleSelectQuestionObject = z.object({
  ...baseQuestionObject,
  options: z
    .array(z.string())
    .min(2, 'At least 2 options are required')
    .max(4, 'Maximum 4 options are allowed'),
  answer: z.array(z.string()).min(1, 'At least one answer is required'),
});

const fillInTheBlanksQuestionObject = z.object({
  type: z.literal(QUESTION_TYPES.FILL_IN_THE_BLANKS),
  title: z.string().min(1, 'Title is required'),
  instructions: z.string().min(1, 'Instructions are required'),
  sentence: z
    .array(z.string())
    .min(1, 'Sentence must contain at least one token'),
  blanks: z
    .array(
      z.object({
        id: z.string().min(1, 'Blank id is required'),
        correctWord: z.string().min(1, 'Correct word is required'),
      })
    )
    .min(1, 'At least one blank is required')
    .max(2, 'At most two blanks are allowed'),
  options: z.array(z.string()).min(1, 'At least one option is required'),
  explanation: z.string().min(1, 'Explanation is required').optional(),
});

const matchTheFollowingItemSchema = z.object({
  id: z.string().min(1, 'Item id is required'),
  text: z.string().min(1, 'Item text is required'),
});

const MAX_MATCH_THE_FOLLOWING_TEXT_LENGTH = 10;

const matchTheFollowingQuestionObject = z.object({
  type: z.literal(QUESTION_TYPES.MATCH_THE_FOLLOWING),
  title: z.string().min(1, 'Title is required'),
  instructions: z.string().min(1, 'Instructions are required'),
  leftColumn: z
    .array(matchTheFollowingItemSchema)
    .min(4, 'Exactly four options are required')
    .max(4, 'Exactly four options are required'),
  rightColumn: z
    .array(matchTheFollowingItemSchema)
    .min(4, 'Exactly four options are required')
    .max(4, 'Exactly four options are required'),
  explanation: z.string().min(1, 'Explanation is required').optional(),
});

const validateMatchTheFollowingColumns = (
  questionObject: unknown,
  ctx: z.RefinementCtx
) => {
  const leftColumn =
    typeof questionObject === 'object' &&
    questionObject !== null &&
    'leftColumn' in questionObject
      ? ((
          questionObject as { leftColumn?: Array<{ id: string; text: string }> }
        ).leftColumn ?? [])
      : [];
  const rightColumn =
    typeof questionObject === 'object' &&
    questionObject !== null &&
    'rightColumn' in questionObject
      ? ((
          questionObject as {
            rightColumn?: Array<{ id: string; text: string }>;
          }
        ).rightColumn ?? [])
      : [];

  if (leftColumn.length !== rightColumn.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'leftColumn and rightColumn must have the same length',
      path: ['questionObject'],
    });
  }

  const leftIds = new Set(leftColumn.map(item => item.id));
  const rightIds = new Set(rightColumn.map(item => item.id));

  if (
    leftIds.size !== rightIds.size ||
    [...leftIds].some(id => !rightIds.has(id))
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        'leftColumn and rightColumn must contain the same set of ids (matching id = correct pair)',
      path: ['questionObject'],
    });
  }

  const normalizeText = (value: string) => value.trim().toLowerCase();
  const leftTextSet = new Set(leftColumn.map(item => normalizeText(item.text)));
  const rightTextSet = new Set(
    rightColumn.map(item => normalizeText(item.text))
  );

  leftColumn.forEach((item, index) => {
    const trimmedText = item.text.trim();
    if (trimmedText.length > MAX_MATCH_THE_FOLLOWING_TEXT_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `leftColumn text must be at most ${MAX_MATCH_THE_FOLLOWING_TEXT_LENGTH} characters`,
        path: ['questionObject', 'leftColumn', index, 'text'],
      });
    }
  });

  rightColumn.forEach((item, index) => {
    const trimmedText = item.text.trim();
    if (trimmedText.length > MAX_MATCH_THE_FOLLOWING_TEXT_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `rightColumn text must be at most ${MAX_MATCH_THE_FOLLOWING_TEXT_LENGTH} characters`,
        path: ['questionObject', 'rightColumn', index, 'text'],
      });
    }
  });

  if (leftTextSet.size !== leftColumn.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'leftColumn must not contain duplicate options',
      path: ['questionObject', 'leftColumn'],
    });
  }

  if (rightTextSet.size !== rightColumn.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'rightColumn must not contain duplicate options',
      path: ['questionObject', 'rightColumn'],
    });
  }
};

const trueOrFalseQuestionObject = z.object({
  type: z.literal(QUESTION_TYPES.TRUE_OR_FALSE),
  question: z
    .string()
    .refine(v => v.trim().length > 0, { message: 'Question is required' })
    .max(1000, 'Question must be less than 1000 characters'),
  image: z.string().nullable().default(null),
  explanation: z.string().min(1, 'Explanation is required').optional(),
  answer: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform(v => v === true || v === 'true'),
});

export const updateQuestionSchema = z
  .object({
    type: z.enum(Object.values(QUESTION_TYPES) as [string, ...string[]]),
    difficultyLevel: z.string().min(1, 'Difficulty level is required'),
    questionObject: z
      .discriminatedUnion('type', [
        z.object({
          type: z.literal(QUESTION_TYPES.SLIDER),
          ...sliderQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.IMAGE_BASED_SLIDER),
          ...sliderQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.MCQ_SINGLE_SELECT),
          ...singleSelectQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.IMAGE_BASED_MCQ_SINGLE_SELECT),
          ...singleSelectQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.MCQ_MULTIPLE_SELECT),
          ...multipleSelectQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.IMAGE_BASED_MCQ_MULTIPLE_SELECT),
          ...multipleSelectQuestionObject.shape,
        }),
        fillInTheBlanksQuestionObject,
        matchTheFollowingQuestionObject,
        trueOrFalseQuestionObject,
      ])
      .or(
        z.union([
          sliderQuestionObject,
          singleSelectQuestionObject,
          multipleSelectQuestionObject,
        ])
      ),
    order: z.coerce.number().min(1, 'Order is required'),
    metadata: z.object({
      generatedByAI: z.boolean().default(true),
      generationDate: z.date().default(new Date()),
    }),
  })
  .superRefine((data, ctx) => {
    const { type, questionObject } = data;

    if (
      type === QUESTION_TYPES.SLIDER ||
      type === QUESTION_TYPES.IMAGE_BASED_SLIDER
    ) {
      if (
        'options' in questionObject &&
        questionObject.options &&
        questionObject.options.length > 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Slider questions should not have options',
          path: ['questionObject', 'options'],
        });
      }
      if ('answer' in questionObject && Array.isArray(questionObject.answer)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Slider questions should have a single string answer',
          path: ['questionObject', 'answer'],
        });
      }

      if (
        !('minimum' in questionObject) ||
        questionObject.minimum === undefined ||
        questionObject.minimum === null
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Minimum is required for slider questions',
          path: ['questionObject', 'minimum'],
        });
      }
      if (
        !('maximum' in questionObject) ||
        questionObject.maximum === undefined ||
        questionObject.maximum === null
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Maximum is required for slider questions',
          path: ['questionObject', 'maximum'],
        });
      }
      if (
        'minimum' in questionObject &&
        'maximum' in questionObject &&
        questionObject.minimum !== undefined &&
        questionObject.maximum !== undefined &&
        questionObject.maximum <= questionObject.minimum
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Maximum must be greater than minimum',
          path: ['questionObject', 'maximum'],
        });
      }
      // Validate answer is within range
      if (
        'minimum' in questionObject &&
        'maximum' in questionObject &&
        'answer' in questionObject &&
        questionObject.answer &&
        questionObject.minimum !== undefined &&
        questionObject.maximum !== undefined
      ) {
        const numAnswer = questionObject.answer as unknown as number;
        if (
          numAnswer !== null &&
          numAnswer !== undefined &&
          (numAnswer < questionObject.minimum ||
            numAnswer > (questionObject.maximum as number))
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Answer must be between ${questionObject.minimum} and ${questionObject.maximum}`,
            path: ['questionObject', 'answer'],
          });
        }
      }
    }

    if (
      type === QUESTION_TYPES.MCQ_MULTIPLE_SELECT ||
      type === QUESTION_TYPES.IMAGE_BASED_MCQ_MULTIPLE_SELECT
    ) {
      if (
        !('options' in questionObject) ||
        !questionObject.options ||
        questionObject.options.length < 2
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Multiple-select questions must have at least 2 options',
          path: ['questionObject', 'options'],
        });
      }
      if ('answer' in questionObject && !Array.isArray(questionObject.answer)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Multiple-select questions should have an array of answers',
          path: ['questionObject', 'answer'],
        });
      }
    }

    if (
      type === QUESTION_TYPES.MCQ_SINGLE_SELECT ||
      type === QUESTION_TYPES.IMAGE_BASED_MCQ_SINGLE_SELECT
    ) {
      if (
        !('options' in questionObject) ||
        !questionObject.options ||
        questionObject.options.length < 2
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Single-select questions must have at least 2 options',
          path: ['questionObject', 'options'],
        });
      }
      if ('answer' in questionObject && Array.isArray(questionObject.answer)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Single-select questions should have a single string answer',
          path: ['questionObject', 'answer'],
        });
      }
    }

    if (type === QUESTION_TYPES.FILL_IN_THE_BLANKS) {
      // Ensure each blank id appears at least once in the sentence tokens
      const sentenceTokens =
        'sentence' in questionObject ? questionObject.sentence || [] : [];
      const blanks =
        'blanks' in questionObject ? questionObject.blanks || [] : [];

      blanks.forEach(
        (blank: { id: string; correctWord: string }, index: number) => {
          if (!sentenceTokens.includes(blank.id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Blank id "${blank.id}" must appear in the sentence tokens`,
              path: ['questionObject', 'sentence', index],
            });
          }
          if (
            !('options' in questionObject) ||
            !questionObject.options ||
            !questionObject.options.includes(blank.correctWord)
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Correct word "${blank.correctWord}" for blank "${blank.id}" must be present in options`,
              path: ['questionObject', 'options'],
            });
          }
        }
      );
    }

    if (type === QUESTION_TYPES.MATCH_THE_FOLLOWING) {
      validateMatchTheFollowingColumns(questionObject, ctx);
    }
  });

export const createQuestionSchema = z
  .object({
    quizId: z.string().min(1, 'Quiz ID is required'),
    type: z.enum(Object.values(QUESTION_TYPES) as [string, ...string[]]),
    difficultyLevel: z.string().min(1, 'Difficulty level is required'),
    questionObject: z
      .discriminatedUnion('type', [
        z.object({
          type: z.literal(QUESTION_TYPES.SLIDER),
          ...sliderQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.IMAGE_BASED_SLIDER),
          ...sliderQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.MCQ_SINGLE_SELECT),
          ...singleSelectQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.IMAGE_BASED_MCQ_SINGLE_SELECT),
          ...singleSelectQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.MCQ_MULTIPLE_SELECT),
          ...multipleSelectQuestionObject.shape,
        }),
        z.object({
          type: z.literal(QUESTION_TYPES.IMAGE_BASED_MCQ_MULTIPLE_SELECT),
          ...multipleSelectQuestionObject.shape,
        }),
        fillInTheBlanksQuestionObject,
        matchTheFollowingQuestionObject,
        trueOrFalseQuestionObject,
      ])
      .or(
        z.union([
          sliderQuestionObject,
          singleSelectQuestionObject,
          multipleSelectQuestionObject,
        ])
      ),
    generatedByAI: z.boolean().default(false),
    order: z.coerce.number().min(1, 'Order is required'),
  })
  .superRefine((data, ctx) => {
    const { type, questionObject } = data;

    if (
      type === QUESTION_TYPES.SLIDER ||
      type === QUESTION_TYPES.IMAGE_BASED_SLIDER
    ) {
      if (
        'options' in questionObject &&
        questionObject.options &&
        questionObject.options.length > 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Slider questions should not have options',
          path: ['questionObject', 'options'],
        });
      }
      if ('answer' in questionObject && Array.isArray(questionObject.answer)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Slider questions should have a single string answer',
          path: ['questionObject', 'answer'],
        });
      }

      if (
        !('minimum' in questionObject) ||
        questionObject.minimum === undefined ||
        questionObject.minimum === null
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Minimum is required for slider questions',
          path: ['questionObject', 'minimum'],
        });
      }
      if (
        !('maximum' in questionObject) ||
        questionObject.maximum === undefined ||
        questionObject.maximum === null
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Maximum is required for slider questions',
          path: ['questionObject', 'maximum'],
        });
      }
      if (
        'minimum' in questionObject &&
        'maximum' in questionObject &&
        questionObject.minimum !== undefined &&
        questionObject.maximum !== undefined &&
        questionObject.maximum <= questionObject.minimum
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Maximum must be greater than minimum',
          path: ['questionObject', 'maximum'],
        });
      }
      // Validate answer is within range
      if (
        'minimum' in questionObject &&
        'maximum' in questionObject &&
        'answer' in questionObject &&
        questionObject.answer &&
        questionObject.minimum !== undefined &&
        questionObject.maximum !== undefined
      ) {
        const numAnswer = questionObject.answer as unknown as number;
        if (
          numAnswer !== null &&
          numAnswer !== undefined &&
          (numAnswer < (questionObject.minimum as number) ||
            numAnswer > (questionObject.maximum as number))
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Answer must be between ${questionObject.minimum} and ${questionObject.maximum}`,
            path: ['questionObject', 'answer'],
          });
        }
      }
    }

    if (
      type === QUESTION_TYPES.MCQ_MULTIPLE_SELECT ||
      type === QUESTION_TYPES.IMAGE_BASED_MCQ_MULTIPLE_SELECT
    ) {
      if (
        !('options' in questionObject) ||
        !questionObject.options ||
        questionObject.options.length < 2
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Multiple-select questions must have at least 2 options',
          path: ['questionObject', 'options'],
        });
      }
      if ('answer' in questionObject && !Array.isArray(questionObject.answer)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Multiple-select questions should have an array of answers',
          path: ['questionObject', 'answer'],
        });
      }
    }

    if (
      type === QUESTION_TYPES.MCQ_SINGLE_SELECT ||
      type === QUESTION_TYPES.IMAGE_BASED_MCQ_SINGLE_SELECT
    ) {
      if (
        !('options' in questionObject) ||
        !questionObject.options ||
        questionObject.options.length < 2
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Single-select questions must have at least 2 options',
          path: ['questionObject', 'options'],
        });
      }
      if ('answer' in questionObject && Array.isArray(questionObject.answer)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Single-select questions should have a single string answer',
          path: ['questionObject', 'answer'],
        });
      }
    }

    if (type === QUESTION_TYPES.MATCH_THE_FOLLOWING) {
      validateMatchTheFollowingColumns(questionObject, ctx);
    }
  });

/**
 * Validates generated question payloads before persistence.
 * Throws with detailed schema errors when invalid.
 */
export function validateGeneratedQuestionWithSchema(
  parsed: {
    type: string;
    difficultyLevel: string;
    data: Record<string, unknown>;
    bloomsTaxonomy?: unknown;
  },
  quizId: string,
  order: number
): {
  type: string;
  difficultyLevel: string;
  data: Record<string, unknown>;
  bloomsTaxonomy: string[];
} {
  const candidateQuestionObject = {
    type: parsed.type,
    ...(parsed.data || {}),
  };

  const schemaResult = createQuestionSchema.safeParse({
    quizId,
    type: parsed.type,
    difficultyLevel: parsed.difficultyLevel,
    questionObject: candidateQuestionObject,
    generatedByAI: true,
    order,
  });

  if (!schemaResult.success) {
    const formattedErrors = schemaResult.error.issues
      .map(issue => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(
      `Generated question failed strict schema validation: ${formattedErrors}`
    );
  }

  const validatedQuestionObject = {
    ...((schemaResult.data.questionObject as Record<string, unknown>) || {}),
  };
  delete validatedQuestionObject.type;

  const bloomsTaxonomy = resolveBloomsTaxonomyForGeneratedQuestion(
    parsed.bloomsTaxonomy,
    schemaResult.data.difficultyLevel
  );

  return {
    type: schemaResult.data.type,
    difficultyLevel: schemaResult.data.difficultyLevel,
    data: validatedQuestionObject,
    bloomsTaxonomy,
  };
}
