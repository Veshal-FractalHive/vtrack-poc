import axios from 'axios';
import logger from '../../../config/logger.js';

export async function fetchSubjectMappersFromEasyPlan(etherId: string) {
  try {
    const subjectMappers = await axios.get(
      `${process.env.EASYPLAN_API_URL}/easy-plan-subjects`,
      {
        headers: {
          'x-api-key': process.env.EASY_ELEVATE_API_KEY,
          etherId,
          'Content-Type': 'application/json',
        },
      }
    );
    const data = subjectMappers.data?.easyPlanSubjects || [];

    return data;
  } catch (error) {
    logger.error(
      `Error in external.easyplan.fetchSubjectMappersFromEasyPlan: ${error}`
    );
    logger.warn(
      'Continuing subject mappers fetch without subjects due to fetch error'
    );

    return { subjectMappers: [] };
  }
}
