export function tryParseJSON<T = unknown>(value: unknown): T | string | null {
  if (typeof value !== 'string') {
    return null;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return value;
  }
}

export { asyncHandler } from './async-handler.js';
