import dotenv from 'dotenv';
import path from 'path';
import logger from './logger.js';
import validateEnv from './validate-env.js';

const envFile =
  process.env.NODE_ENV === 'prod'
    ? '.env.prod'
    : process.env.NODE_ENV === 'dev'
      ? '.env.dev'
      : process.env.NODE_ENV === 'internal'
        ? '.env.internal'
        : '.env.local';

dotenv.config({ path: path.resolve(process.cwd(), envFile) });

logger.info(`Environment variable loaded from -->> ${envFile}`);

const envConfig = validateEnv();

export default envConfig;
