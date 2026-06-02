import { nanoid } from 'nanoid';
import logger from '../../config/logger.js';

export async function generateFileName(
  extension: string = 'png',
  folderName: string = ''
) {
  try {
    const fileName = `${nanoid()}.${extension}`;
    const key = `${folderName}/${fileName}`;
    return key;
  } catch (error) {
    logger.error(`Error in generateFileName: ${error}`);
    throw error;
  }
}
