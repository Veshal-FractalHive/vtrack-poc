// model switcher
import { ChatOpenAI } from '@langchain/openai';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { LLMConfig, LLMProvider } from './model.js';

/**
 * Default retry configuration for LLM calls
 * LangChain automatically handles rate limits (429) and transient errors
 */
const DEFAULT_RETRY_CONFIG = {
  maxRetries: 3, // Retry up to 3 times on failure
};

export function createLLM(config: LLMConfig) {
  switch (config.provider) {
    case LLMProvider.OPENAI:
      return new ChatOpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        model: config.model,
        temperature: config.temperature ?? 1,
        maxRetries: DEFAULT_RETRY_CONFIG.maxRetries,
        // LangChain automatically handles rate limits with exponential backoff
      });
    case LLMProvider.GEMINI:
      return new ChatGoogleGenerativeAI({
        apiKey: process.env.GOOGLE_API_KEY,
        model: config.model,
        temperature: config.temperature ?? 0.7,
        maxRetries: DEFAULT_RETRY_CONFIG.maxRetries,
        // LangChain automatically handles rate limits with exponential backoff
      });
    default:
      throw new Error(`Unsupported LLM provider: ${config.provider}`);
  }
}
