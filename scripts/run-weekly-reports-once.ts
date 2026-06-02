/**
 * One-off script to run the weekly report job.
 * With no args: uses the previous week (Mon–Sun) from today (normal flow).
 * With --start and --end: uses that date range for report generation.
 * With --json: prints report payloads as JSON (no PDF generation or S3/DB).
 * With --generatedAt: forces generatedAt timestamp for saved generated-report docs.
 *
 * Usage (from project root):
 *   npm run run:weekly-reports
 *   npm run run:weekly-reports -- --start=2025-12-16 --end=2025-12-22
 *   npm run run:weekly-reports -- --json
 *   npm run run:weekly-reports -- --start=2026-03-01 --end=2026-03-07 --json
 *   npm run run:weekly-reports -- --start=2026-03-01 --end=2026-03-07 --generatedAt=2026-04-01T10:30:00.000Z
 */

import '../src/config/env.js';
import connectDB from '../src/config/db.js';
import {
  runWeeklyReportsForStudentsWhoAttempted,
  type RunWeeklyReportsOptions,
} from '../src/services/schedule/jobs/schedule-weekly-report.js';

function parseArgs(): RunWeeklyReportsOptions | undefined {
  const args = process.argv.slice(2);
  let startStr: string | undefined;
  let endStr: string | undefined;
  let jsonOnly = false;
  let generatedAtStr: string | undefined;
  for (const arg of args) {
    if (arg.startsWith('--start=')) startStr = arg.slice(8);
    if (arg.startsWith('--end=')) endStr = arg.slice(6);
    if (arg === '--json') jsonOnly = true;
    if (arg.startsWith('--generatedAt=')) generatedAtStr = arg.slice(14);
  }
  const generatedAt = generatedAtStr ? new Date(generatedAtStr) : undefined;
  if (generatedAt && Number.isNaN(generatedAt.getTime())) {
    return undefined;
  }
  if (!startStr || !endStr) {
    if (jsonOnly) {
      const prevMonday = new Date();
      prevMonday.setUTCDate(prevMonday.getUTCDate() - 7 - (prevMonday.getUTCDay() + 6) % 7);
      prevMonday.setUTCHours(0, 0, 0, 0);
      const weekEnd = new Date(prevMonday);
      weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
      weekEnd.setUTCHours(23, 59, 59, 999);
      return {
        weekStart: prevMonday,
        weekEnd,
        jsonOnly: true,
        ...(generatedAt && { generatedAt }),
      };
    }
    return undefined;
  }
  const weekStart = new Date(startStr);
  const weekEnd = new Date(endStr);
  if (Number.isNaN(weekStart.getTime()) || Number.isNaN(weekEnd.getTime())) {
    return undefined;
  }
  weekStart.setUTCHours(0, 0, 0, 0);
  weekEnd.setUTCHours(23, 59, 59, 999);
  if (weekStart > weekEnd) return undefined;
  return {
    weekStart,
    weekEnd,
    ...(jsonOnly && { jsonOnly: true }),
    ...(generatedAt && { generatedAt }),
  };
}

const main = async () => {
  try {
    await connectDB();

    const options = parseArgs();
    if (options) {
      console.log(
        `Running weekly reports for week ${options.weekStart.toISOString()} - ${options.weekEnd.toISOString()}...\n`
      );
      if (options.generatedAt) {
        console.log(
          `Using generatedAt override: ${options.generatedAt.toISOString()}\n`
        );
      }
    } else {
      console.log(
        'Running weekly reports for students who attempted in the previous week (normal flow)...\n'
      );
    }

    const result = await runWeeklyReportsForStudentsWhoAttempted(options);

    if (options?.jsonOnly && result.reports) {
      console.log(JSON.stringify(result.reports, null, 2));
    } else {
      console.log('Result:', JSON.stringify({ classesProcessed: result.classesProcessed, totalReportsGenerated: result.totalReportsGenerated, ...(result.errors?.length && { errors: result.errors }) }, null, 2));
    }
    if (result.errors?.length) {
      console.error('Errors:', result.errors);
    }
  } catch (err) {
    console.error('Script failed:', err);
    process.exit(1);
  } finally {
    const mongoose = await import('mongoose');
    await mongoose.default.disconnect();
    console.log('\nDisconnected from DB. Done.');
    process.exit(0);
  }
};

main();
