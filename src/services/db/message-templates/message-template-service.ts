import { MessageTemplate } from '../../../models/db/message-template-model.js';
import { MessageTemplateType } from '../../../utils/constants/message-template.js';
import * as PAGINATION_CONSTANTS from '../../../utils/constants/pagination.js';

export const getMessageTemplate = async (type: string, templateType: string) =>
  await MessageTemplate.findOne({ type, templateType });

export const createMessageTemplate = async (data: {
  content: string;
  messageTemplateType: string;
  messageTemplateTypeCategory: string;
  school: string[];
}) => await MessageTemplate.create(data);

export const updateMessageTemplate = async (
  messageTemplateType: string,
  content: string,
  messageTemplateTypeCategory: string
) =>
  await MessageTemplate.findOneAndUpdate(
    { messageTemplateType, messageTemplateTypeCategory },
    { content },
    { new: true }
  );

// export const getAllTemplateMessage = async (
//   messageTemplateType?: string,
//   pageNumber: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
//   limitNumber: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
//   sortOrder: 'asc' | 'desc',
//   sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD
// ) => {
//   const query: Record<string, unknown> = messageTemplateType
//     ? { messageTemplateType }
//     : {};
//   query.isActive = true;
//   return await MessageTemplate.find(query).skip(skip)
//   .limit(limitNumber)
//   .sort({ [sortField]: sortDirection }).select(' -__v -updatedAt');
// };

export const getAllTemplateMessage = async (
  messageTemplateType?: string,
  pageNumber: number = PAGINATION_CONSTANTS.DEFAULT_PAGE,
  limitNumber: number = PAGINATION_CONSTANTS.DEFAULT_LIMIT,
  sortOrder: 'asc' | 'desc' = PAGINATION_CONSTANTS.SORT_ORDER.DESC,
  sortField: string = PAGINATION_CONSTANTS.DEFAULT_SORT_FIELD
) => {
  const query: Record<string, unknown> = messageTemplateType
    ? { messageTemplateType }
    : {};
  query.isActive = true;

  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const skip = (pageNumber - 1) * limitNumber;

  const totalCount = await MessageTemplate.countDocuments(query);

  const messageTemplates = await MessageTemplate.find(query)
    .skip(skip)
    .limit(limitNumber)
    .sort({ [sortField]: sortDirection })
    .select(' -__v -updatedAt');

  return {
    messageTemplates,
    currentPage: pageNumber,
    totalPages: Math.ceil(totalCount / limitNumber),
    totalCount,
    limit: limitNumber,
  };
};

export const getAllTemplateMessageByCategory = async (
  messageTemplateType: string,
  messageTemplateTypeCategory: string
) => {
  return await MessageTemplate.find({
    messageTemplateType,
    messageTemplateTypeCategory,
  }).select('-__v -updatedAt');
};

export const getMessageTemplateContentBySchool = async (
  messageTemplateType: string,
  messageTemplateTypeCategory: string,
  school: string
) => {
  const [template] = await MessageTemplate.aggregate([
    {
      $match: {
        messageTemplateType,
        messageTemplateTypeCategory,
        school: { $in: [school] },
        isActive: true,
        isEnabled: true,
      },
    },
    {
      $sample: { size: 1 },
    },
    {
      $project: {
        _id: 0,
        content: 1,
      },
    },
  ]);

  return template ?? null;
};

export const createMessageTemplateDb = async (data: {
  content: string;
  messageTemplateType: string;
  messageTemplateTypeCategory: string;
  school: string[];
  isEnabled: boolean;
}) => await MessageTemplate.create(data);

export const updateTemplateMessageStatus = async (
  messageTemplateId: string,
  status: boolean
) =>
  await MessageTemplate.findByIdAndUpdate(
    messageTemplateId,
    { isEnabled: status },
    { new: true }
  );

export const disableAllTemplateMessagesBySchool = async (
  school: string,
  messageTemplateType: MessageTemplateType
) =>
  await MessageTemplate.updateMany(
    { school, messageTemplateType },
    { isEnabled: false }
  );

export const deleteTemplateMessageForTemplateTypeByTemplateId = async (
  messageTemplateId: string
) => await MessageTemplate.findByIdAndDelete(messageTemplateId);

export const deactivateTemplateMessage = async (messageTemplateId: string) =>
  await MessageTemplate.findByIdAndUpdate(
    messageTemplateId,
    { isActive: false },
    { new: true }
  );

/**
 * Get report remarks for a category. Filters by report-messages type, isActive and isEnabled.
 */
export const getRemarks = async (category: string) => {
  const messageTemplates = await MessageTemplate.find({
    messageTemplateType: MessageTemplateType.REPORT_MESSAGES,
    messageTemplateTypeCategory: category,
    isActive: true,
    isEnabled: true,
  });
  return messageTemplates.map(template => template.content);
};
