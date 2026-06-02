import {
  GEMINI_MODELS,
  OPENAI_MODELS,
} from '../../../utils/constants/model.js';

// model registry
export enum LLMProvider {
  OPENAI = 'openai',
  GEMINI = 'gemini',
}

export type LLMConfig = {
  provider: LLMProvider;
  model: string;
  temperature?: number;
};

// All available model names
export const AVAILABLE_MODELS = [...OPENAI_MODELS, ...GEMINI_MODELS] as const;

export function getLLMConfigFromModelName(
  modelName: string | undefined | null
): Partial<LLMConfig> | undefined {
  if (!modelName || modelName.trim().length === 0) {
    return undefined;
  }

  const lowerModelName = modelName.toLowerCase().trim();

  // Check for Gemini models
  if (lowerModelName.includes('gemini')) {
    return {
      provider: LLMProvider.GEMINI,
      model: modelName.trim(),
    };
  }

  // Default to OpenAI for gpt models or any other model
  return {
    provider: LLMProvider.OPENAI,
    model: modelName.trim(),
  };
}
