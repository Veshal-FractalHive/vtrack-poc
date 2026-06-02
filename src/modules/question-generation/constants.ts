import { QUIZ_MODE } from '../../utils/constants/quiz.js';

export const QUIZ_TYPES = {
  QUICK_QUIZ: {
    mode: QUIZ_MODE.QUICK_QUIZ,
    description: 'Formative assessment covering recent lesson(s)',
    contentSource: 'lesson_plan_content',
  },
  UNIT_TEST: {
    mode: QUIZ_MODE.UNIT_TEST,
    description: 'Comprehensive assessment after unit/chapter completion',
    contentSource: 'chapter_content',
  },
  PRACTICE: {
    mode: QUIZ_MODE.PRACTICE_MODE,
    description: 'Autonomous practice with adaptive difficulty',
    contentSource: 'chapter_content',
  },
} as const;

export const GRADES = {
  GRADE_1: {
    name: 'Grade 1',
    displayName: 'Grade 1 (Ages 6-7)',
    ageRange: { min: 6, max: 7 },
    maxWordsPerQuestion: 15,
    sentenceComplexity: 'very simple',
    vocabularyLevel: 'basic',
    cognitiveLevel: ['Remember', 'Understand'],
  },
  GRADE_2: {
    name: 'Grade 2',
    displayName: 'Grade 2 (Ages 7-8)',
    ageRange: { min: 7, max: 8 },
    maxWordsPerQuestion: 15,
    sentenceComplexity: 'simple',
    vocabularyLevel: 'basic with some subject vocabulary',
    cognitiveLevel: ['Remember', 'Understand', 'Apply'],
  },
  GRADE_3: {
    name: 'Grade 3',
    displayName: 'Grade 3 (Ages 8-9)',
    ageRange: { min: 8, max: 9 },
    maxWordsPerQuestion: 25,
    sentenceComplexity: 'moderate',
    vocabularyLevel: 'grade-appropriate academic vocabulary',
    cognitiveLevel: ['Understand', 'Apply', 'Analyze'],
  },
  GRADE_4: {
    name: 'Grade 4',
    displayName: 'Grade 4 (Ages 9-10)',
    ageRange: { min: 9, max: 10 },
    maxWordsPerQuestion: 35,
    sentenceComplexity: 'moderate to complex',
    vocabularyLevel: 'academic vocabulary with subject terms',
    cognitiveLevel: ['Apply', 'Analyze', 'Evaluate'],
  },
  GRADE_5: {
    name: 'Grade 5',
    displayName: 'Grade 5 (Ages 10-11)',
    ageRange: { min: 10, max: 11 },
    maxWordsPerQuestion: 50,
    sentenceComplexity: 'complex',
    vocabularyLevel: 'advanced academic vocabulary',
    cognitiveLevel: ['Analyze', 'Evaluate', 'Create'],
  },
} as const;

export const SUBJECTS = {
  MATHEMATICS: {
    name: 'Mathematics',
    questionTypeDistribution: {
      mcq: 60,
      msq: 20,
      slider: 20,
    },
  },
  SCIENCE: {
    name: 'Science',
    questionTypeDistribution: {
      mcq: 60,
      msq: 30,
      slider: 10,
    },
  },
  ENGLISH: {
    name: 'English',
    questionTypeDistribution: {
      mcq: 70,
      msq: 25,
      slider: 5,
    },
  },
  SOCIAL_STUDIES: {
    name: 'Social Studies',
    questionTypeDistribution: {
      mcq: 65,
      msq: 30,
      slider: 5,
    },
  },
  EVS: {
    name: 'EVS',
    questionTypeDistribution: {
      mcq: 65,
      msq: 30,
      slider: 5,
    },
  },
} as const;

export const CURRICULA = {
  CBSE: {
    name: 'CBSE',
    fullName: 'Central Board of Secondary Education',
    country: 'India',
    contextGuidelines: {
      names: 'Indian names (Ravi, Priya, Amit, Anjali)',
      cities: 'Indian cities (Delhi, Mumbai, Chennai, Bangalore)',
      currency: 'Indian Rupees (₹)',
      units: 'Metric system',
      examples:
        'Indian context (rickshaws, local transport, Indian foods, festivals)',
    },
  },
  ICSE: {
    name: 'ICSE',
    fullName: 'Indian Certificate of Secondary Education',
    country: 'India',
    contextGuidelines: {
      names: 'Indian names',
      cities: 'Indian cities',
      currency: 'Indian Rupees (₹)',
      units: 'Metric system',
      examples: 'Indian context with slightly more formal language',
    },
  },
  CAMBRIDGE: {
    name: 'Cambridge',
    fullName: 'Cambridge Assessment International Education',
    country: 'International',
    contextGuidelines: {
      names: 'International names',
      cities: 'Global cities',
      currency: 'Various or generic',
      units: 'Metric system',
      examples: 'International context, multicultural scenarios',
    },
  },
  TN_STATE: {
    name: 'Tamil Nadu State Board',
    fullName: 'Tamil Nadu State Board of Education',
    country: 'India',
    contextGuidelines: {
      names: 'Tamil and Indian names',
      cities: 'Tamil Nadu cities (Chennai, Madurai, Coimbatore)',
      currency: 'Indian Rupees (₹)',
      units: 'Metric system',
      examples: 'Tamil Nadu and South Indian context',
    },
  },
  PUC: {
    name: 'PUC',
    fullName: 'Pre-University Course (Karnataka)',
    country: 'India',
    contextGuidelines: {
      names: 'Kannada and Indian names',
      cities: 'Karnataka cities (Bangalore, Mysore, Mangalore)',
      currency: 'Indian Rupees (₹)',
      units: 'Metric system',
      examples: 'Karnataka and South Indian context',
    },
  },
} as const;

export const DIFFICULTY_LEVELS_CONFIG = {
  EASY: {
    name: 'Easy',
    characteristics: {
      focus: 'Basic recall, simple concepts, straightforward answers',
      steps: 'Single-step reasoning',
      language: 'Simple, clear language',
    },
  },
  MEDIUM: {
    name: 'Medium',
    characteristics: {
      focus: 'Application of concepts, analysis, moderate complexity',
      steps: '2-3 step reasoning',
      language: 'Moderate complexity',
    },
  },
  HARD: {
    name: 'Hard',
    characteristics: {
      focus: 'Complex reasoning, synthesis of multiple concepts, evaluation',
      steps: 'Multi-step, deep understanding',
      language: 'Complex scenarios, advanced for grade',
    },
  },
} as const;

/** Bloom's Taxonomy (2001) – standalone from difficulty. Use for bloomsTaxonomy field. */
export const BLOOM_TAXONOMY_LEVELS = [
  'Remember',
  'Understand',
  'Apply',
  'Analyze',
  'Evaluate',
  'Create',
] as const;

export const BLOOM_TAXONOMY_CONFIG: Record<
  string,
  { skill: string; description: string; examples: string }
> = {
  Remember: {
    skill: 'Remember',
    description: 'Recall facts and basic concepts',
    examples: 'Define, list, identify',
  },
  Understand: {
    skill: 'Understand',
    description: 'Explain ideas or concepts',
    examples: 'Summarize, describe',
  },
  Apply: {
    skill: 'Apply',
    description: 'Use information in new situations',
    examples: 'Solve, implement',
  },
  Analyze: {
    skill: 'Analyze',
    description: 'Draw connections among ideas',
    examples: 'Compare, differentiate',
  },
  Evaluate: {
    skill: 'Evaluate',
    description: 'Justify a decision or opinion',
    examples: 'Critique, defend',
  },
  Create: {
    skill: 'Create',
    description: 'Produce new or original work',
    examples: 'Design, develop',
  },
};

export const QUESTION_TYPES_CONFIG = [
  {
    type: 'mcq-single-select',
    description: 'Multiple Choice Question with Single Select Answer',
    prompt: 'Create a multiple choice question with a single select answer.',
    exampleFormat: {
      question: 'What is the capital of France?',
      options: ['London', 'Paris', 'Berlin', 'Madrid'],
      answer: 'Paris',
    },
  },
  {
    type: 'mcq-multiple-select',
    description: 'Multiple Choice Question with Multiple Select Answer',
    prompt: 'Create a multiple choice question with multiple select answers.',
    exampleFormat: {
      question: 'Which of the following are primary colors?',
      options: ['Red', 'Green', 'Blue', 'Yellow'],
      answer: ['Red', 'Blue', 'Yellow'],
    },
  },
  {
    type: 'slider',
    description: 'Slider Question with Numberic Answer',
    prompt: 'Create a slider question where the answer is a numeric value.',
    exampleFormat: {
      question: 'How many eyes does a human have?',
      minimum: 0,
      maximum: 10,
      answer: '2',
    },
  },
  {
    type: 'fill_in_the_blanks',
    description:
      'Fill-in-the-blanks question where students drag and drop words to complete a sentence.',
    prompt:
      'Create a fill-in-the-blanks question with 1 or 2 blanks. Provide a sentence split into tokens, an array of blanks (min 1, max 2) with ids and correct words, and an options list containing all correct words and some distractors.',
    exampleFormat: {
      title: 'The Cat on the Mat',
      instructions:
        'Drag and drop the correct words into the blanks to complete the sentence.',
      sentence: ['The', 'blank1', 'is', 'sitting', 'on', 'the', 'blank2', '.'],
      blanks: [
        { id: 'blank1', correctWord: 'cat' },
        { id: 'blank2', correctWord: 'mat' },
      ],
      options: ['cat', 'dog', 'mat', 'hat'],
    },
  },
  {
    type: 'match_the_following',
    description:
      'Match the following: students drag each left item to the correct right item (same id = correct pair). Exactly 4 options required.',
    prompt:
      'Create a match-the-following question with exactly 4 options. Provide a title, instructions, leftColumn (array of { id, text }, exactly 4 items), and rightColumn (array of { id, text }, exactly 4 items). Matching ids in left and right form the correct pair. Do NOT include an answer field. Do NOT add _id to items.',
    exampleFormat: {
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
    },
  },
  {
    type: 'true_or_false',
    description:
      'True or False: a statement that the student marks as true or false.',
    prompt:
      'Create a true-or-false question. Provide a clear statement (question) and the correct answer as true or false. No options array needed.',
    exampleFormat: {
      question: 'The Earth is the third planet from the Sun.',
      answer: true,
      explanation: 'Earth is the third planet in our solar system.',
    },
  },
] as const;

// Base mappings for validations and models
export const QUESTION_TYPES = {
  MCQ_SINGLE_SELECT: 'mcq-single-select',
  MCQ_MULTIPLE_SELECT: 'mcq-multiple-select',
  SLIDER: 'slider',
  IMAGE_BASED_MCQ_SINGLE_SELECT: 'image-based-mcq-single-select',
  IMAGE_BASED_MCQ_MULTIPLE_SELECT: 'image-based-mcq-multiple-select',
  IMAGE_BASED_SLIDER: 'image-based-slider',
  FILL_IN_THE_BLANKS: 'fill_in_the_blanks',
  MATCH_THE_FOLLOWING: 'match_the_following',
  TRUE_OR_FALSE: 'true_or_false',
} as const;

export const DIFFICULTY_LEVELS = {
  EASY: 'easy',
  MEDIUM: 'medium',
  HARD: 'hard',
} as const;

export const DEFAULT_DIFFICULTY_PERCENTAGE = {
  EASY: 70,
  MEDIUM: 20,
  HARD: 10,
} as const;

export const DEFAULT_QUESTION_COUNT = 10;
