import moment from 'moment';
import logger from '../config/logger.js';
import Quiz from '../models/db/quiz-model.js';
import { QUIZ_STATUS } from '../utils/constants/quiz.js';
import StudentStreak from '../models/db/student-streak-model.js';
import StudentAttempt from '../models/db/student-attempts-model.js';
import { STUDENT_ATTEMPT_STATUS } from '../utils/constants/question.js';

// step 1: find active quizes
// step 2: take the school, curriculum, grade, division from the active quizes
// step 3: using the school, curriculum, grade, division, get the student streaks
// step 4: take the etherId from the student streaks and also take the quizIds from the active quizes
// step 5: find the student attempts for the etherId and quizIds
// step 6: if there is no document inside the student attempts then i need to make the update the student streak back to 0.

async function findExpiredQuizzesToday() {
  logger.info('Finding quizzes that expired today...');

  const now = moment.utc().toDate();
  const todayStart = moment.utc().startOf('day').toDate();

  logger.info(
    `Current UTC time: ${moment.utc().format('YYYY-MM-DD HH:mm:ss')}`
  );

  const result = await Quiz.aggregate([
    // Stage 1: Filter expired quizzes
    {
      $match: {
        'scheduleSettings.isPublished': true,
        status: QUIZ_STATUS.APPROVED,
        'scheduleSettings.endDate': {
          $lt: now,
          $gte: todayStart,
        },
      },
    },

    // Stage 2: Use facet to do two operations in parallel
    {
      $facet: {
        // Branch 1: Get all quizIds
        allQuizIds: [
          {
            $project: {
              _id: 1,
            },
          },
        ],

        // Branch 2: Create unique groups
        uniqueGroups: [
          // Unwind division array to create separate documents
          {
            $unwind: '$metaData.division',
          },

          // Group by school, curriculum, grade, division
          {
            $group: {
              _id: {
                school: '$metaData.school',
                curriculum: '$metaData.curriculum',
                grade: '$metaData.grade',
                division: '$metaData.division',
              },
              quizIds: { $push: '$_id' },
            },
          },

          // Reshape the output
          {
            $project: {
              _id: 0,
              school: '$_id.school',
              curriculum: '$_id.curriculum',
              grade: '$_id.grade',
              division: '$_id.division',
              quizIds: 1,
            },
          },

          // Optional: Sort by school, curriculum, grade, division
          {
            $sort: {
              school: 1,
              curriculum: 1,
              grade: 1,
              division: 1,
            },
          },
        ],
      },
    },

    // Stage 3: Reshape final output
    {
      $project: {
        quizIds: {
          $map: {
            input: '$allQuizIds',
            as: 'quiz',
            in: '$$quiz._id',
          },
        },
        uniqueGroups: '$uniqueGroups',
        totalQuizzes: { $size: '$allQuizIds' },
      },
    },
  ]);

  const data = result[0] || {
    quizIds: [],
    uniqueGroups: [],
    totalQuizzes: 0,
  };

  logger.info(`Found ${data.totalQuizzes} quizzes that expired today`);
  logger.info(`Created ${data.uniqueGroups.length} unique groups`);

  return data;
}

async function findStudentStreaksDocuments(data: any) {
  logger.info('Finding student streak documents...');

  const { uniqueGroups } = data;

  if (!uniqueGroups || uniqueGroups.length === 0) {
    logger.info('No unique groups found.');
    return [];
  }

  // Process each group and find its students
  const groupedResults = [];

  for (const group of uniqueGroups) {
    const students = await StudentStreak.find({
      'studentInfo.school': group.school,
      'studentInfo.curriculum': group.curriculum,
      'studentInfo.grade': group.grade,
      'studentInfo.division': group.division,
    }).lean();

    groupedResults.push({
      ...group,
      students,
      studentCount: students.length,
    });
  }

  const totalStudents = groupedResults.reduce(
    (sum, group) => sum + group.studentCount,
    0
  );

  logger.info(
    `Found ${totalStudents} students across ${groupedResults.length} groups`
  );

  return groupedResults;
}

async function findStudentAttemptsDocuments(groupedResults: any[]) {
  logger.info('Finding student attempts and identifying missing attempts...');

  const studentsToResetStreak = [];
  let totalStudentsChecked = 0;
  let totalStudentsWithNoAttempt = 0;

  for (const group of groupedResults) {
    const { school, curriculum, grade, division, quizIds, students } = group;

    logger.info(
      `\n📋 Processing group: ${school}_${curriculum}_${grade}_${division}`
    );
    logger.info(`   Students: ${students.length}, Quizzes: ${quizIds.length}`);

    if (students.length === 0 || quizIds.length === 0) {
      logger.info('   ⏭️  Skipping (no students or quizzes)');
      continue;
    }

    // Extract all etherIds from students
    const studentEtherIds = students.map((s: any) => s.studentInfo.etherId);

    // Find all completed attempts for these students and quizzes
    const completedAttempts = await StudentAttempt.find({
      quizId: { $in: quizIds },
      'studentInfo.etherId': { $in: studentEtherIds },
      status: STUDENT_ATTEMPT_STATUS.COMPLETED,
    }).lean();

    logger.info(`   Found ${completedAttempts.length} completed attempts`);

    // Create a Set of etherIds who completed at least one quiz
    const studentsWhoCompleted = new Set(
      completedAttempts.map((attempt: any) => attempt.studentInfo.etherId)
    );

    // Find students who did NOT complete any quiz
    for (const student of students) {
      const etherId = student.studentInfo.etherId;
      totalStudentsChecked++;

      if (!studentsWhoCompleted.has(etherId)) {
        // Student did NOT complete any quiz in this group
        logger.info(
          `   ❌ ${student.studentInfo.name} (${etherId}) - No attempts found`
        );

        studentsToResetStreak.push({
          etherId,
          name: student.studentInfo.name,
          school,
          curriculum,
          grade,
          division,
          currentStreak: student.streakData.quizData.currentStreakCount,
          quizIds: quizIds.map((id: any) => id.toString()),
        });

        totalStudentsWithNoAttempt++;
      } else {
        logger.info(
          `   ✅ ${student.studentInfo.name} (${etherId}) - Completed`
        );
      }
    }
  }

  logger.info(`\n📊 Summary:`);
  logger.info(`   Total students checked: ${totalStudentsChecked}`);
  logger.info(`   Students with no attempts: ${totalStudentsWithNoAttempt}`);
  logger.info(
    `   Students who completed quizzes: ${totalStudentsChecked - totalStudentsWithNoAttempt}`
  );

  return studentsToResetStreak;
}

export async function resetStreaksForExpiredQuizzes() {
  try {
    logger.info('🔥 Starting streak reset process for expired quizzes...\n');

    // Step 1: Find expired quizzes
    const expiredQuizzesData = await findExpiredQuizzesToday();

    if (expiredQuizzesData.totalQuizzes === 0) {
      logger.info('✅ No expired quizzes today. Exiting.');
      return {
        success: true,
        message: 'No expired quizzes',
        streaksReset: 0,
      };
    }

    // Step 2: Find student streaks grouped by school/curriculum/grade/division
    const groupedResults =
      await findStudentStreaksDocuments(expiredQuizzesData);

    if (groupedResults.length === 0) {
      logger.info('✅ No students found. Exiting.');
      return {
        success: true,
        message: 'No students found',
        streaksReset: 0,
      };
    }

    // Step 3: Find students who didn't attempt any quiz
    const studentsToReset = await findStudentAttemptsDocuments(groupedResults);

    if (studentsToReset.length === 0) {
      logger.info('✅ All students completed their quizzes. No resets needed.');
      return {
        success: true,
        message: 'All students completed quizzes',
        streaksReset: 0,
      };
    }

    // Step 4: Reset streaks for students who didn't attempt
    logger.info(
      `\n🔄 Resetting streaks for ${studentsToReset.length} students...`
    );

    let streaksReset = 0;

    for (const student of studentsToReset) {
      // Only reset if they have an active streak
      if (student.currentStreak > 0) {
        const updated = await StudentStreak.updateOne(
          { 'studentInfo.etherId': student.etherId },
          {
            $set: {
              'streakData.quizData.currentStreakCount': 0,
              'streakData.quizData.currentStreakStartDate': null,
            },
          }
        );

        if (updated.modifiedCount > 0) {
          logger.info(
            `   ✅ Reset ${student.name} (${student.etherId}) - Streak was ${student.currentStreak}`
          );
          streaksReset++;
        }
      } else {
        logger.info(
          `   ⏭️  ${student.name} (${student.etherId}) - Already at 0 streak`
        );
      }
    }

    logger.info(`\n✅ Streak reset complete!`);
    logger.info(`   Streaks reset: ${streaksReset}`);

    return {
      success: true,
      message: 'Streak reset completed',
      totalStudentsChecked: studentsToReset.length,
      streaksReset,
      studentsToReset: studentsToReset.map(s => ({
        etherId: s.etherId,
        name: s.name,
        previousStreak: s.currentStreak,
      })),
    };
  } catch (error) {
    logger.error('❌ Error in streak reset process:', error);
    throw error;
  }
}
