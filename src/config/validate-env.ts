import { AppError } from '../utils/AppError.js';
import logger from './logger.js';

interface EnvConfig {
  PORT: number;
  NODE_ENV: string;
  MONGO_URI: string;
  OPENAI_API_KEY: string;
  ETHER_USER_API: string;
  ETHER_USER_AUTHORIZATION_TOKEN: string;
  CLIENT_ID: string;
  AWS_S3_REGION: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_S3_BUCKET_NAME: string;
  PINECONE_API_KEY_DEV: string;
  PINECONE_API_FETCH_BY_METADATA: string;
}

const validateEnv = (): EnvConfig => {
  const errors: string[] = [];

  const checkRequired = (
    key: string,
    value: string | undefined
  ): string | undefined => {
    if (!value) {
      return `${key} is required but not set`;
    }
    if (value.trim() === '') {
      return `${key} is required but is empty`;
    }
    return undefined;
  };

  const PORT = process.env.PORT;
  const NODE_ENV = process.env.NODE_ENV || 'development';

  const mongoError = checkRequired('MONGO_URI', process.env.MONGO_URI);
  if (mongoError) errors.push(mongoError);

  const openAiError = checkRequired(
    'OPENAI_API_KEY',
    process.env.OPENAI_API_KEY
  );
  if (openAiError) errors.push(openAiError);

  const etherApiError = checkRequired(
    'ETHER_USER_API',
    process.env.ETHER_USER_API
  );
  if (etherApiError) errors.push(etherApiError);

  const etherTokenError = checkRequired(
    'ETHER_USER_AUTHORIZATION_TOKEN',
    process.env.ETHER_USER_AUTHORIZATION_TOKEN
  );
  if (etherTokenError) errors.push(etherTokenError);

  const clientIdError = checkRequired('CLIENT_ID', process.env.CLIENT_ID);
  if (clientIdError) errors.push(clientIdError);

  const s3RegionError = checkRequired(
    'AWS_S3_REGION',
    process.env.AWS_S3_REGION
  );
  if (s3RegionError) errors.push(s3RegionError);

  const awsAccessKeyError = checkRequired(
    'AWS_ACCESS_KEY_ID',
    process.env.AWS_ACCESS_KEY_ID
  );
  if (awsAccessKeyError) errors.push(awsAccessKeyError);

  const awsSecretKeyError = checkRequired(
    'AWS_SECRET_ACCESS_KEY',
    process.env.AWS_SECRET_ACCESS_KEY
  );
  if (awsSecretKeyError) errors.push(awsSecretKeyError);

  const awsBucketNameError = checkRequired(
    'AWS_S3_BUCKET_NAME',
    process.env.AWS_S3_BUCKET_NAME
  );
  if (awsBucketNameError) errors.push(awsBucketNameError);

  const pineconeKeyError = checkRequired(
    'PINECONE_API_KEY_DEV',
    process.env.PINECONE_API_KEY_DEV
  );
  if (pineconeKeyError) errors.push(pineconeKeyError);

  const pineconeMetadataError = checkRequired(
    'PINECONE_API_FETCH_BY_METADATA',
    process.env.PINECONE_API_FETCH_BY_METADATA
  );
  if (pineconeMetadataError) errors.push(pineconeMetadataError);

  if (errors.length > 0) {
    logger.error('Environment validation failed:');
    errors.forEach(error => logger.error(`  - ${error}`));
    throw new AppError(
      `Missing required environment variables:\n${errors.map(e => `  - ${e}`).join('\n')}`,
      500
    );
  }

  logger.info('✓ All required environment variables validated successfully');

  return {
    PORT: PORT ? Number(PORT) : 3001,
    NODE_ENV,
    MONGO_URI: process.env.MONGO_URI!,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY!,
    ETHER_USER_API: process.env.ETHER_USER_API!,
    ETHER_USER_AUTHORIZATION_TOKEN: process.env.ETHER_USER_AUTHORIZATION_TOKEN!,
    CLIENT_ID: process.env.CLIENT_ID!,
    AWS_S3_REGION: process.env.AWS_S3_REGION!,
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID!,
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY!,
    AWS_S3_BUCKET_NAME: process.env.AWS_S3_BUCKET_NAME!,
    PINECONE_API_KEY_DEV: process.env.PINECONE_API_KEY_DEV!,
    PINECONE_API_FETCH_BY_METADATA: process.env.PINECONE_API_FETCH_BY_METADATA!,
  };
};

export default validateEnv;
