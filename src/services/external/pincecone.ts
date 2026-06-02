import logger from '../../config/logger.js';
import { getIndex } from '../../config/pinecone.js';
import openai from '../../config/openai.js';

const PINECONE_NAMESPACE = '__default__';

export const getRelevantVectors = async (
  queryEmbedding: number[],
  chaptersIds: string[]
) => {
  try {
    const index = await getIndex();

    const response = await index.namespace(PINECONE_NAMESPACE).query({
      vector: queryEmbedding,
      topK: 5,
      includeValues: false,
      includeMetadata: true,
      filter: {
        chapterId: {
          $in: chaptersIds,
        },
      },
    });

    return response.matches || [];
  } catch (error) {
    logger.error(
      'Error in services.external.pinecone.getRelevantVectors',
      error
    );
    throw error;
  }
};

export const getEmbedding = async (text: string) => {
  try {
    const response = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: text,
      dimensions: 1024,
    });
    return response.data[0].embedding;
  } catch (error) {
    logger.error('Error in services.external.pinecone.getEmbedding', error);
    throw error;
  }
};
