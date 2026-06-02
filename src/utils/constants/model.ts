export const OPENAI_MODELS = [
  'gpt-5',
  'gpt-5-mini',
  'gpt-5.1',
  'gpt-5.2',
] as const;

export const GEMINI_MODELS = ['gemini-2.5-pro', 'gemini-2.5-flash'] as const;

export const LLM_MODELS = [...OPENAI_MODELS, ...GEMINI_MODELS] as const;

export type LlmModel = (typeof LLM_MODELS)[number];
