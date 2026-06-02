/**
 * Seed test data for weekly report generation from CSV files.
 * Creates quizzes, student attempts, and student streaks so you can run
 *   npm run run:weekly-reports -- --start=2025-12-16 --end=2025-12-22
 *
 * Usage (from project root):
 *   npm run seed:report-test
 *   npx tsx scripts/seed-report-test-data.ts
 *
 * CSVs: seed-data/quizzes.csv, seed-data/student_attempts.csv, seed-data/student_streaks.csv
 * Avoid commas inside field values.
 */

import fs from 'fs';
import path from 'path';
import '../src/config/env.js';
import connectDB from '../src/config/db.js';
import Quiz from '../src/models/db/quiz-model.js';
import StudentAttempt from '../src/models/db/student-attempts-model.js';
import StudentStreak from '../src/models/db/student-streak-model.js';
import { QUIZ_MODE, QUIZ_STATUS } from '../src/utils/constants/quiz.js';
import { LLM_MODELS } from '../src/utils/constants/model.js';
import { STUDENT_ATTEMPT_STATUS } from '../src/utils/constants/question.js';

const SEED_DATA_DIR = path.join(process.cwd(), 'seed-data');

function parseCsv(filePath: string): string[][] {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/).filter(line => line.trim());
  return lines.map(line => line.split(',').map(cell => cell.trim()));
}

function csvToObjects<T extends Record<string, string>>(rows: string[][]): T[] {
  if (rows.length < 2) return [];
  const headers = rows[0];
  const result: T[] = [];
  for (let i = 1; i < rows.length; i++) {
    const obj: Record<string, string> = {};
    headers.forEach((h, j) => {
      obj[h] = rows[i][j] ?? '';
    });
    result.push(obj as T);
  }
  return result;
}

async function main() {
  await connectDB();

  const quizRows = parseCsv(path.join(SEED_DATA_DIR, 'quizzes.csv'));
  const attemptRows = parseCsv(path.join(SEED_DATA_DIR, 'student_attempts.csv'));
  const streakRows = parseCsv(path.join(SEED_DATA_DIR, 'student_streaks.csv'));

  const quizzesData = csvToObjects<{
    mode: string;
    school: string;
    curriculum: string;
    grade: string;
    division: string;
    subject: string;
    title: string;
    topic: string;
    duration: string;
    academicYearFrom: string;
    academicYearTo: string;
  }>(quizRows);

  const attemptsData = csvToObjects<{
    quiz_title: string;
    etherId: string;
    name: string;
    email: string;
    school: string;
    curriculum: string;
    grade: string;
    division: string;
    totalTimeSpent: string;
    totalPoints: string;
    maxPoints: string;
    submittedAt: string;
  }>(attemptRows);

  const streaksData = csvToObjects<{
    etherId: string;
    name: string;
    email: string;
    school: string;
    curriculum: string;
    grade: string;
    division: string;
    currentStreakCount: string;
    longestStreakCount: string;
  }>(streakRows);

  const quizTitleToId: Record<string, string> = {};

  // 1. Create quizzes
  for (const row of quizzesData) {
    const startDate = new Date(row.academicYearFrom);
    const endDate = new Date(row.academicYearTo);
    const quiz = await Quiz.create({
      mode: row.mode,
      details: {
        topic: row.topic,
        title: row.title,
        duration: parseInt(row.duration, 10) || 30,
      },
      settings: {
        questionCount: '10',
        difficultyPercentage: { easy: 34, medium: 33, hard: 33 },
      },
      scheduleSettings: {
        startDate,
        endDate,
        allowRetake: false,
        isPublished: true,
      },
      metaData: {
        school: row.school,
        curriculum: row.curriculum,
        grade: row.grade,
        division: [row.division],
        subject: row.subject,
      },
      materials: {
        chapters: [],
        lessonPlans: [],
        resources: [],
      },
      model: LLM_MODELS[0],
      status: QUIZ_STATUS.APPROVED,
      userInfo: {
        name: 'Shruti Pathak',
        email: 'shreyas+teacher11@technogise.com',
        createdBy: 'Ijrsad47d4yDlPtj',
        updatedBy: 'Ijrsad47d4yDlPtj',
      },
      academicYear: {
        from: row.academicYearFrom,
        to: row.academicYearTo,
        id: '',
      },
    });
    quizTitleToId[row.title] = quiz._id.toString();
    console.log(`Created quiz: ${row.title} (${quiz._id})`);
  }

  // 2. Create student attempts
  for (const row of attemptsData) {
    const quizId = quizTitleToId[row.quiz_title];
    if (!quizId) {
      console.warn(`Quiz not found for title "${row.quiz_title}", skipping attempt`);
      continue;
    }
    const totalPoints = parseInt(row.totalPoints, 10) || 0;
    const maxPoints = parseInt(row.maxPoints, 10) || 10;
    const totalTimeSpent = parseInt(row.totalTimeSpent, 10) || 0;
    const submittedAt = new Date(row.submittedAt.trim());
    if (Number.isNaN(submittedAt.getTime())) {
      console.warn(`Invalid submittedAt "${row.submittedAt}" for ${row.name} @ ${row.quiz_title}, skipping attempt`);
      continue;
    }

    await StudentAttempt.create({
      quizId,
      studentInfo: {
        etherId: row.etherId,
        name: row.name,
        email: row.email,
        school: row.school,
        curriculum: row.curriculum,
        grade: row.grade,
        division: row.division,
      },
      attemptNumber: 1,
      status: STUDENT_ATTEMPT_STATUS.COMPLETED,
      timing: {
        startTime: submittedAt,
        endTime: submittedAt,
        totalTimeSpent,
      },
      responses: [],
      scoring: {
        totalQuestions: maxPoints,
        answeredQuestions: maxPoints,
        correctAnswers: totalPoints,
        incorrectAnswers: maxPoints - totalPoints,
        totalPoints,
        maxPoints,
      },
      metadata: { submittedAt },
    });
    console.log(`Created attempt: ${row.name} @ ${row.quiz_title}`);
  }

  // 3. Upsert student streaks
  for (const row of streaksData) {
    const currentStreak = parseInt(row.currentStreakCount, 10) || 0;
    const longestStreak = parseInt(row.longestStreakCount, 10) || 0;
    await StudentStreak.findOneAndUpdate(
      { 'studentInfo.etherId': row.etherId },
      {
        $set: {
          studentInfo: {
            etherId: row.etherId,
            name: row.name,
            email: row.email,
            school: row.school,
            curriculum: row.curriculum,
            grade: row.grade,
            division: row.division,
          },
          'streakData.quizData.currentStreakCount': currentStreak,
          'streakData.quizData.longestStreakCount': longestStreak,
          'streakData.accuracyData.currentStreakCount': 0,
          'streakData.accuracyData.longestStreakCount': 0,
        },
      },
      { upsert: true, new: true }
    );
    console.log(`Upserted streak: ${row.name}`);
  }

  console.log('\nSeed done. Run reports for week 2025-12-16 to 2025-12-22:');
  console.log('  npm run run:weekly-reports -- --start=2025-12-16 --end=2025-12-22');
}

main()
  .catch(err => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    const mongoose = await import('mongoose');
    await mongoose.default.disconnect();
    console.log('Disconnected from DB.');
    process.exit(0);
  });
