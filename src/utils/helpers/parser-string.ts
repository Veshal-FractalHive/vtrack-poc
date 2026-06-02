import logger from '../../config/logger.js';

export const parseIfString = (value: string) => {
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        return JSON.parse(value);
      } catch (error) {
        logger.error(`Error in parseIfString: ${error}`);
        return value;
      }
    }
    return value;
  }
  return value;
};
