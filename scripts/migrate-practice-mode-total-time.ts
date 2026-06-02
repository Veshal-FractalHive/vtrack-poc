/**
 * Backfill timing.totalTimeSpent for all StudentAttempts on Practice Mode quizzes.
 * Sets total = sum(responses[].questionTimeSpent) (same rule as persistPracticeModeTotalTime).
 *
 * Usage (from project root):
 *   npm run migrate:practice-mode-timing
 *   npx tsx scripts/migrate-practice-mode-total-time.ts
 *   npx tsx scripts/migrate-practice-mode-total-time.ts --dry-run
 */

import '../src/config/env.js';
import connectDB from '../src/config/db.js';
import mongoose from 'mongoose';
import Quiz from '../src/models/db/quiz-model.js';
import StudentAttempt from '../src/models/db/student-attempts-model.js';
import { QUIZ_MODE } from '../src/utils/constants/quiz.js';

function totalTimeFromResponses(
  responses: Array<{ questionTimeSpent?: number }> | null | undefined
): number {
  return (responses ?? []).reduce(
    (sum, r) => sum + (Number(r?.questionTimeSpent) || 0),
    0
  );
}

function parseArgs(argv: string[]) {
  return {
    dryRun: argv.includes('--dry-run'),
  };
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));

  await connectDB();

  const practiceQuizIds = await Quiz.find({ mode: QUIZ_MODE.PRACTICE_MODE })
    .select('_id')
    .lean();

  if (practiceQuizIds.length === 0) {
    console.log('No Practice Mode quizzes found. Nothing to migrate.');
    await mongoose.disconnect();
    process.exit(0);
  }

  const quizIdList = practiceQuizIds.map(q => q._id);
  console.log(`Practice Mode quizzes: ${quizIdList.length}`);

  const attempts = await StudentAttempt.find({
    quizId: { $in: quizIdList },
  })
    .select('_id quizId timing.totalTimeSpent responses')
    .lean();

  console.log(`Student attempts to scan: ${attempts.length}`);
  if (dryRun) {
    console.log('DRY RUN — no writes will be performed.');
  }

  const bulkOps: Array<{
    updateOne: {
      filter: { _id: mongoose.Types.ObjectId };
      update: { $set: { 'timing.totalTimeSpent': number } };
    };
  }> = [];
  let unchanged = 0;
  let wouldZeroOut = 0;
  const sampleChanges: Array<{
    attemptId: string;
    quizId: string;
    before: number;
    after: number;
  }> = [];

  for (const attempt of attempts) {
    const nextTotal = totalTimeFromResponses(
      attempt.responses as Array<{ questionTimeSpent?: number }>
    );
    const previousTotal = Number(attempt.timing?.totalTimeSpent) || 0;

    if (nextTotal === previousTotal) {
      unchanged += 1;
      continue;
    }

    if (nextTotal === 0 && previousTotal > 0) {
      wouldZeroOut += 1;
    }

    if (sampleChanges.length < 10) {
      sampleChanges.push({
        attemptId: attempt._id.toString(),
        quizId: attempt.quizId.toString(),
        before: previousTotal,
        after: nextTotal,
      });
    }

    bulkOps.push({
      updateOne: {
        filter: { _id: attempt._id },
        update: { $set: { 'timing.totalTimeSpent': nextTotal } },
      },
    });
  }

  console.log(`Unchanged: ${unchanged}`);
  console.log(`To update: ${bulkOps.length}`);
  if (wouldZeroOut > 0) {
    console.log(
      `Warning: ${wouldZeroOut} attempt(s) will go from >0 stored total to 0 (no questionTimeSpent on responses).`
    );
  }

  if (sampleChanges.length > 0) {
    console.log('Sample changes (before → after seconds):');
    for (const row of sampleChanges) {
      console.log(
        `  attempt=${row.attemptId} quiz=${row.quizId} ${row.before} → ${row.after}`
      );
    }
  }

  if (bulkOps.length === 0) {
    console.log('Migration complete — all attempts already match summed question times.');
    await mongoose.disconnect();
    process.exit(0);
  }

  if (dryRun) {
    console.log(`Dry run finished. Would update ${bulkOps.length} attempt(s).`);
    await mongoose.disconnect();
    process.exit(0);
  }

  const batchSize = 500;
  let updated = 0;
  for (let i = 0; i < bulkOps.length; i += batchSize) {
    const batch = bulkOps.slice(i, i + batchSize);
    const result = await StudentAttempt.bulkWrite(batch);
    updated += result.modifiedCount;
    console.log(
      `Batch ${Math.floor(i / batchSize) + 1}: modified ${result.modifiedCount}`
    );
  }

  console.log(`Migration complete. Updated ${updated} student attempt(s).`);
  await mongoose.disconnect();
  process.exit(0);
}

main().catch(async error => {
  console.error('Migration failed:', error);
  try {
    await mongoose.disconnect();
  } catch {
    // ignore disconnect errors
  }
  process.exit(1);
});
