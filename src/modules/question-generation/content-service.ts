import {
  getEmbedding,
  getRelevantVectors,
} from '../../services/external/pincecone.js';
import { fetchLessonPlanFromEasyPlan } from '../../services/external/easyplan/lesson-plan.js';
import { parseTextFromS3PDF } from '../../services/external/s3/pdf-parser.js';
import { CombinedContent } from './types.js';

export async function gatherCombinedContent(
  topic: string,
  chapters: string[],
  lessonPlans: string[],
  etherId: string,
  resources?: string[],
  existingResourceText?: string | null
): Promise<CombinedContent> {
  // Skip Pinecone when no chapters (avoids invalid $in: [] and unnecessary embedding call)
  const chapterRelevantVectors =
    chapters?.length > 0
      ? await getRelevantVectors(await getEmbedding(topic), chapters)
      : [];

  const lpData =
    lessonPlans?.length > 0
      ? await fetchLessonPlanFromEasyPlan(lessonPlans, etherId)
      : { lessonPlanSections: [] };

  const resourceText =
    existingResourceText || (await parseResources(resources || []));

  return {
    chapters: chapterRelevantVectors || [],
    lessonPlans: lpData?.lessonPlanSections || [],
    resourceText: resourceText || undefined,
  };
}

export async function parseResources(resourceUrls: string[]): Promise<string> {
  if (!resourceUrls || resourceUrls.length === 0) return '';
  const parsedTexts = await Promise.all(
    resourceUrls.map(url => parseTextFromS3PDF(url))
  );
  return parsedTexts.join('\n\n');
}
