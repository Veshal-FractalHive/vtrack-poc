import { populateHTMLTemplate } from './populateHTML.js';
import { generatePDFFromHTML } from './pdf-generator.js';

// Helper function to format time in seconds to readable format
function formatTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${hours} hour${hours > 1 ? 's' : ''}`;
  }
  if (minutes > 0) {
    return `${minutes} min${minutes > 1 ? 's' : ''}`;
  }
  return `${secs} sec${secs !== 1 ? 's' : ''}`;
}

// Helper function to format percentage
function formatPercentage(value: number): string {
  return `${Math.round(value)}%`;
}

// Helper function to get status string from status object or string (Performance Snapshot uses string)
function getStatusString(status: any): string {
  if (!status) return 'On Track';
  if (typeof status === 'string') return status;
  const statusKey = Object.keys(status)[0];
  return status[statusKey] || 'On Track';
}

// Helper function to format change percentage
function formatChange(currentWeek: number, lastWeek: number): string {
  const change = currentWeek - lastWeek;
  if (change === 0) return '0%';
  const sign = change > 0 ? '+' : '';
  return `${sign}${Math.round(change)}%`;
}

// Transform report data from generateCompleteReport to populateHTMLTemplate format
export function transformReportData(report: any) {
  const { studentInfo, weekAtGlance, performanceSnapshot, detailedActivity } =
    report;

  // Transform weekAtGlance
  const weekAtAGlance = {
    timeSpent: formatTime(weekAtGlance.timeSpent || 0),
    overallAverage: formatPercentage(weekAtGlance.overallAverage || 0),
    quizStreak: `${weekAtGlance.quizStreak?.currentStreakCount || 0} days`,
    status: getStatusString(weekAtGlance.status),
    remarks:
      Array.isArray(weekAtGlance.remarks) && weekAtGlance.remarks.length > 0
        ? weekAtGlance.remarks[0].replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
        : 'Keep up the good work!',
  };

  // Transform performanceSnapshot
  const transformedPerformanceSnapshot = performanceSnapshot.map(
    (snapshot: any) => ({
      subject: snapshot.subject,
      lastWeek: formatPercentage(snapshot.lastWeek || 0),
      currentWeek: formatPercentage(snapshot.currentWeek || 0),
      change: formatChange(snapshot.currentWeek || 0, snapshot.lastWeek || 0),
      status: getStatusString(snapshot.status),
    })
  );

  // Transform detailedActivity
  const transformedDetailedActivity: Record<string, any[]> = {};

  // Get subjects from performanceSnapshot to create entries for each
  const subjects = performanceSnapshot.map((snapshot: any) => snapshot.subject);

  // If no subjects, create a general category
  if (subjects.length === 0) {
    subjects.push('General');
  }

  // For each subject, create a detailedActivity entry
  subjects.forEach((subject: string) => {
    const subjectActivity: any[] = [];

    // Add score change
    const subjectSnapshot = performanceSnapshot.find(
      (s: any) => s.subject === subject
    );
    const scoreChange = subjectSnapshot
      ? subjectSnapshot.currentWeek - subjectSnapshot.lastWeek
      : detailedActivity.score || 0;

    subjectActivity.push({ score: Math.round(scoreChange) });

    // Transform modes structure to the expected format
    Object.entries(detailedActivity.modes || {}).forEach(
      ([mode, quizzes]: [string, any]) => {
        const modeGroup: any = {
          mode: mode,
          quizzes: [],
        };

        Object.entries(quizzes).forEach(
          ([quizName, quizData]: [string, any]) => {
            // modeGroup.quizzes.push({
            //   quizName,
            //   score: `${quizData.score}/${quizData.totalScore}`,
            //   time: formatTime(quizData.time || 0),
            // });
            // Only include quizzes that match the current subject
            if (quizData.subject === subject) {
              modeGroup.quizzes.push({
                quizName,
                score: `${quizData.score}/${quizData.totalScore}`,
                time: formatTime(quizData.time || 0),
              });
            }
          }
        );

        if (modeGroup.quizzes.length > 0) {
          subjectActivity.push(modeGroup);
        }
      }
    );

    if (subjectActivity.length > 1) {
      transformedDetailedActivity[subject] = subjectActivity;
    }
  });

  // If no detailed activity was created, create a default entry
  if (Object.keys(transformedDetailedActivity).length === 0) {
    transformedDetailedActivity['General'] = [{ score: 0 }];
  }

  return {
    school: studentInfo.school,
    student: {
      name: studentInfo.name,
      grade: studentInfo.grade,
      curriculum: studentInfo.curriculum,
      week: studentInfo.week,
    },
    weekAtAGlance,
    performanceSnapshot: transformedPerformanceSnapshot,
    detailedActivity: transformedDetailedActivity,
  };
}

/**
 * Generate PDF buffer from report data
 * @param report - Report data from generateCompleteReport
 * @returns PDF buffer
 */
export async function generatePDFFromReport(report: any): Promise<Buffer> {
  // Transform the data to match populateHTMLTemplate format
  const transformedData = transformReportData(report);
  // Generate HTML
  const html = await populateHTMLTemplate(transformedData);

  // Generate PDF
  const pdfBuffer = await generatePDFFromHTML(html, {
    format: 'A4',
    printBackground: true,
  });

  return pdfBuffer;
}
