import axios from 'axios';
import logger from '../../../config/logger.js';

export async function fetchLessonPlanFromEasyPlan(
  lessonPlanIds: string[],
  etherId: string
) {
  try {
    if (!lessonPlanIds || lessonPlanIds.length === 0) {
      return { lessonPlanSections: [] };
    }
    const lessonPlans = await axios.post(
      `${process.env.EASYPLAN_API_URL}/lessonPlans/sections`,
      {
        ids: lessonPlanIds,
      },
      {
        headers: {
          'x-api-key': process.env.EASY_ELEVATE_API_KEY,
          etherId,
          'Content-Type': 'application/json',
        },
      }
    );
    return lessonPlans.data;
  } catch (error) {
    logger.error(
      `Error in external.easyplan.fetchLessonPlanFromEasyPlan: ${error}`
    );
    logger.warn(
      'Continuing lesson plan fetch without lesson plans due to fetch error'
    );

    return { lessonPlanSections: [] };
  }
}
