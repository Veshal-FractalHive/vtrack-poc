/**
 * Seed subject mapper records to database.
 * Usage: npm run seed:subject-mappers
 */
import mongoose from 'mongoose';
import '../src/config/env.js';
import connectDB from '../src/config/db.js';
import SubjectMappers from '../src/models/db/subject-mappers-model.js';

type SubjectMap = {
  school: string;
  curriculum: string;
  grade: number;
  division: string;
  subject: string;
  easyPlanSubject: string;
};

const subjectMaps: SubjectMap[] = [
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'A', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'A', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'A', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'A', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'A', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'B', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'B', subject: 'EVS', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'B', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'B', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'B', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 1, division: 'B', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'A', subject: 'ENGLISH LANGUAGE', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'A', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'A', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'A', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'A', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'B', subject: 'ENGLISH LANGUAGE', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'B', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'B', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'B', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 2, division: 'B', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'A', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'A', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'A', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'A', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'A', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'B', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'B', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'B', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'B', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 3, division: 'B', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'A', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'A', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'A', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'A', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'A', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'B', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'B', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'B', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'B', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 4, division: 'B', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'A', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'A', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'A', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'A', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'A', subject: 'SCIENCE', easyPlanSubject: 'Science' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'B', subject: 'ENGLISH', easyPlanSubject: 'English' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'B', subject: 'GEOGRAPHY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'B', subject: 'HISTORY', easyPlanSubject: 'Social Studies' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'B', subject: 'MATHS', easyPlanSubject: 'Mathematics' },
  { school: 'LOCAL', curriculum: 'CBSE', grade: 5, division: 'B', subject: 'SCIENCE', easyPlanSubject: 'Science' },
];

async function main() {
  await connectDB();

  const operations = subjectMaps.map((row) => ({
    updateOne: {
      filter: {
        school: row.school,
        curriculum: row.curriculum,
        grade: String(row.grade),
        division: row.division,
        subject: row.subject,
      },
      update: {
        $set: {
          school: row.school,
          curriculum: row.curriculum,
          grade: String(row.grade),
          division: row.division,
          subject: row.subject,
          easyPlanSubject: row.easyPlanSubject,
        },
      },
      upsert: true,
    },
  }));

  const result = await SubjectMappers.bulkWrite(operations);
  console.log('Subject mappers seed completed.');
  console.log(`Inserted: ${result.upsertedCount}`);
  console.log(`Updated: ${result.modifiedCount}`);
  console.log(`Matched: ${result.matchedCount}`);
}

main()
  .catch((error) => {
    console.error('Failed to seed subject mappers:', error);
    process.exit(1);
  })
  .finally(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
