import mongoose from 'mongoose';
import StudentAttempt from '../../../models/db/student-attempts-model.js';
import { STUDENT_ATTEMPT_STATUS } from '../../../utils/constants/question.js';

type AttemptCountParams = {
  quizIds: (mongoose.Types.ObjectId | string)[];
  studentEtherIds?: string[];
};

export async function getUniqueAttemptedQuizCountsByStudent({
  quizIds,
  studentEtherIds,
}: AttemptCountParams): Promise<Map<string, number>> {
  if (quizIds.length === 0) return new Map();
  const normalizedQuizIds = quizIds.map(
    id => new mongoose.Types.ObjectId(String(id))
  );
  const match: Record<string, unknown> = {
    quizId: { $in: normalizedQuizIds },
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  };
  if (studentEtherIds && studentEtherIds.length > 0) {
    match['studentInfo.etherId'] = { $in: studentEtherIds };
  }
  const rows = await StudentAttempt.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          studentEtherId: '$studentInfo.etherId',
          quizId: '$quizId',
        },
      },
    },
    {
      $group: {
        _id: '$_id.studentEtherId',
        attemptedCount: { $sum: 1 },
      },
    },
  ]);
  return new Map(
    rows.map(row => [String(row._id), Number(row.attemptedCount ?? 0)])
  );
}

export async function getUniqueAttemptedQuizCount({
  quizIds,
  studentEtherId,
}: {
  quizIds: (mongoose.Types.ObjectId | string)[];
  studentEtherId?: string;
}): Promise<number> {
  if (quizIds.length === 0) return 0;
  const normalizedQuizIds = quizIds.map(
    id => new mongoose.Types.ObjectId(String(id))
  );
  const match: Record<string, unknown> = {
    quizId: { $in: normalizedQuizIds },
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  };
  if (studentEtherId?.trim()) {
    match['studentInfo.etherId'] = studentEtherId.trim();
  }
  const rows = await StudentAttempt.aggregate([
    { $match: match },
    { $group: { _id: '$quizId' } },
    { $count: 'attemptedCount' },
  ]);
  return Number(rows[0]?.attemptedCount ?? 0);
}
