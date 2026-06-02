import LlmModelRegistry from '../../../models/db/llm-model-registry-model.js';
import {
  GEMINI_MODELS,
  OPENAI_MODELS,
} from '../../../utils/constants/model.js';
import { LLMProvider } from '../../../services/external/llm/model.js';

type Provider = `${LLMProvider}`;

const buildDefaultModels = () => {
  const openAiModels = OPENAI_MODELS.map(name => ({
    name,
    provider: LLMProvider.OPENAI,
    toShow: true,
    isRecommended: true,
  }));

  const geminiModels = GEMINI_MODELS.map(name => ({
    name,
    provider: LLMProvider.GEMINI,
    toShow: true,
    isRecommended: true,
  }));

  return [...openAiModels, ...geminiModels] as Array<{
    name: string;
    provider: Provider;
    toShow: boolean;
    isRecommended: boolean;
  }>;
};

export async function ensureDefaultModelsSeeded(): Promise<void> {
  const total = await LlmModelRegistry.countDocuments({});
  if (total > 0) return;

  const defaults = buildDefaultModels();
  await LlmModelRegistry.bulkWrite(
    defaults.map(model => ({
      updateOne: {
        filter: { name: model.name },
        update: { $set: model },
        upsert: true,
      },
    }))
  );
}

export async function listTeacherModels(filters?: { provider?: Provider }) {
  const query: Record<string, unknown> = { toShow: true };
  if (filters?.provider) {
    query.provider = filters.provider;
  }

  return LlmModelRegistry.find(query)
    .select({ _id: 0, name: 1, provider: 1, isRecommended: 1 })
    .sort({ isRecommended: -1, name: 1 })
    .lean();
}

export async function listAdminModels(filters?: {
  provider?: Provider;
  toShow?: boolean;
  isRecommended?: boolean;
}) {
  const query: Record<string, unknown> = {};
  if (filters?.provider) query.provider = filters.provider;
  if (filters?.toShow !== undefined) query.toShow = filters.toShow;
  if (filters?.isRecommended !== undefined)
    query.isRecommended = filters.isRecommended;

  return LlmModelRegistry.find(query)
    .select({ _id: 0, name: 1, provider: 1, toShow: 1, isRecommended: 1 })
    .sort({ isRecommended: -1, name: 1 })
    .lean();
}

export async function updateModelFlags(
  name: string,
  update: { toShow?: boolean; isRecommended?: boolean },
  updatedBy?: { etherId?: string; name?: string; email?: string }
) {
  const updateOps: Record<string, unknown> = {};
  if (update.toShow !== undefined) updateOps.toShow = update.toShow;
  if (update.isRecommended !== undefined)
    updateOps.isRecommended = update.isRecommended;

  if (updatedBy) updateOps.updated_by = updatedBy;

  const doc = await LlmModelRegistry.findOneAndUpdate(
    { name },
    { $set: updateOps },
    { new: true }
  ).lean();

  return doc;
}
