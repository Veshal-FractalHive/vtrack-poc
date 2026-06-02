import { Pinecone } from '@pinecone-database/pinecone';

if (!process.env.PINECONE_API_KEY_DEV || !process.env.PINECONE_INDEX_NAME) {
  throw new Error('PINECONE_API_KEY_DEV or PINECONE_INDEX_NAME is not set');
}
const pinecone = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY_DEV,
});

export const getIndex = async () => {
  return pinecone.index(process.env.PINECONE_INDEX_NAME as string);
};
