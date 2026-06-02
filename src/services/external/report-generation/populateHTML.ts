import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import s3Client from '../../../config/s3.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
//const templateHasDetailedActivityBanner = false;
const WEEK_AT_A_GLANCE_MARKER = 'section-banner-text">This Week at a Glance';
const PERFORMANCE_SNAPSHOT_MARKER = 'section-banner-text">Performance Snapshot';

/** Reusable img markup for placeholders so both local and S3 templates render without emojis */
const SCHOOL_ICON_PLACEHOLDER =
  '<img src="{{schoolIconUrl}}" alt="" class="school-icon" style="width:22px;height:22px;object-fit:contain;flex-shrink:0" />';
const REPORT_BUTTON_ICON_PLACEHOLDER =
  '<img src="{{noteIconReportButtonBase64}}" alt="" class="report-icon" style="width:18px;height:18px;object-fit:contain;flex-shrink:0" />';

/**
 * Normalize template HTML so legacy emoji markup is replaced with placeholder-based img tags.
 * Ensures both local and S3 templates render without emojis (e.g. 🏫, 📄).
 */
const normalizeTemplateForIcons = (html: string): string => {
  let out = html;
  // School icon: replace <span class="school-icon">🏫</span> or any char in that span
  out = out.replace(
    /<span\s+class="school-icon"\s*>[\s\S]*?<\/span>/gi,
    SCHOOL_ICON_PLACEHOLDER
  );
  // Report button icon: replace <span class="report-icon">📄</span> or any char in that span
  out = out.replace(
    /<span\s+class="report-icon"\s*>[\s\S]*?<\/span>/gi,
    REPORT_BUTTON_ICON_PLACEHOLDER
  );
  return out;
};

// Base64 encoded star icons
const starIconBase64 =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTE5Ljk0NyA3LjE4MDk3QzE5Ljg4NDIgNi45OTU4MyAxOS43Njg1IDYuODMzMTYgMTkuNjE0MiA2LjcxMzAzQzE5LjQ2IDYuNTkyOSAxOS4yNzM5IDYuNTIwNTcgMTkuMDc5IDYuNTA0OTdMMTMuMzc4IDYuMDUxOTdMMTAuOTExIDAuNTkwOTY4QzEwLjgzMjUgMC40MTUwOCAxMC43MDQ3IDAuMjY1Njg5IDEwLjU0MzEgMC4xNjA4MjVDMTAuMzgxNSAwLjA1NTk2MTIgMTAuMTkzIDAuMDAwMTA1ODc5IDEwLjAwMDQgMS41MDM3OWUtMDdDOS44MDc3MSAtMC4wMDAxMDU1NzggOS42MTkxNiAwLjA1NTU0MjggOS40NTc0NSAwLjE2MDIyOUM5LjI5NTc0IDAuMjY0OTE2IDkuMTY3NzkgMC40MTQxNjYgOS4wODkwMyAwLjU4OTk2OEw2LjYyMjAzIDYuMDUxOTdMMC45MjEwMjYgNi41MDQ5N0MwLjcyOTQ4MiA2LjUyMDE0IDAuNTQ2MzY0IDYuNTkwMTggMC4zOTM1ODEgNi43MDY3QzAuMjQwNzk4IDYuODIzMjIgMC4xMjQ4MTkgNi45ODEyOSAwLjA1OTUxOTQgNy4xNjJDMC4wMDU3ODAzOCA3LjM0MjcxIC0wLjAxNzYzNTkgNy41Mzg0IDAuMDI1MzcxMiA3LjcyNTY3QzAuMDY4Mzc4NCA3LjkxMjk0IDAuMTY0NDI3IDguMDgzODUgMC4zMDIwMjYgOC4yMTc5N0w0LjUxNTAzIDEyLjMyNUwzLjAyNTAzIDE4Ljc3N0MyLjk3OTc4IDE4Ljk3MjMgMi45OTQyOCAxOS4xNzY3IDMuMDY2NjUgMTkuMzYzNkMzLjEzOTAxIDE5LjU1MDYgMy4yNjU4OSAxOS43MTE1IDMuNDMwODMgMTkuODI1NEMzLjU5NTc3IDE5LjkzOTQgMy43OTExNSAyMC4wMDExIDMuOTkxNjEgMjAuMDAyNkM0LjE5MjA4IDIwLjAwNDIgNC4zODgzNyAxOS45NDU0IDQuNTU1MDMgMTkuODM0TDEwIDE2LjIwNEwxNS40NDUgMTkuODM0QzE1LjYxNTQgMTkuOTQ3MSAxNS44MTYyIDIwLjAwNTMgMTYuMDIwNyAyMC4wMDA4QzE2LjIyNTEgMTkuOTk2MyAxNi40MjMyIDE5LjkyOTMgMTYuNTg4NCAxOS44MDg5QzE2Ljc1MzYgMTkuNjg4NCAxNi44NzggMTkuNTIwMyAxNi45NDQ4IDE5LjMyN0MxNy4wMTE2IDE5LjEzMzggMTcuMDE3NiAxOC45MjQ3IDE2Ljk2MiAxOC43MjhMMTUuMTMzIDEyLjMyOEwxOS42NjkgOC4yNDU5N0MxOS45NjYgNy45Nzc5NyAyMC4wNzUgNy41NTk5NyAxOS45NDcgNy4xODA5N1oiIGZpbGw9ImJsYWNrIi8+Cjwvc3ZnPg==';

const starIconYellowBase64 =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTE5Ljk0NyA3LjE4MDk3QzE5Ljg4NDIgNi45OTU4MyAxOS43Njg1IDYuODMzMTYgMTkuNjE0MiA2LjcxMzAzQzE5LjQ2IDYuNTkyOSAxOS4yNzM5IDYuNTIwNTcgMTkuMDc5IDYuNTA0OTdMMTMuMzc4IDYuMDUxOTdMMTAuOTExIDAuNTkwOTY4QzEwLjgzMjUgMC40MTUwOCAxMC43MDQ3IDAuMjY1Njg5IDEwLjU0MzEgMC4xNjA4MjVDMTAuMzgxNSAwLjA1NTk2MTIgMTAuMTkzIDAuMDAwMTA1ODc5IDEwLjAwMDQgMS41MDM3OWUtMDdDOS44MDc3MSAtMC4wMDAxMDU1NzggOS42MTkxNiAwLjA1NTU0MjggOS40NTc0NSAwLjE2MDIyOUM5LjI5NTc0IDAuMjY0OTE2IDkuMTY3NzkgMC40MTQxNjYgOS4wODkwMyAwLjU4OTk2OEw2LjYyMjAzIDYuMDUxOTdMMC45MjEwMjYgNi41MDQ5N0MwLjcyOTQ4MiA2LjUyMDE0IDAuNTQ2MzY0IDYuNTkwMTggMC4zOTM1ODEgNi43MDY3QzAuMjQwNzk4IDYuODIzMjIgMC4xMjQ4MTkgNi45ODEyOSAwLjA1OTUxOTQgNy4xNjJDMC4wMDU3ODAzOCA3LjM0MjcxIC0wLjAxNzYzNTkgNy41Mzg0IDAuMDI1MzcxMiA3LjcyNTY3QzAuMDY4Mzc4NCA3LjkxMjk0IDAuMTY0NDI3IDguMDgzODUgMC4zMDIwMjYgOC4yMTc5N0w0LjUxNTAzIDEyLjMyNUwzLjAyNTAzIDE4Ljc3N0MyLjk3OTc4IDE4Ljk3MjMgMi45OTQyOCAxOS4xNzY3IDMuMDY2NjUgMTkuMzYzNkMzLjEzOTAxIDE5LjU1MDYgMy4yNjU4OSAxOS43MTE1IDMuNDMwODMgMTkuODI1NEMzLjU5NTc3IDE5LjkzOTQgMy43OTExNSAyMC4wMDExIDMuOTkxNjEgMjAuMDAyNkM0LjE5MjA4IDIwLjAwNDIgNC4zODgzNyAxOS45NDU0IDQuNTU1MDMgMTkuODM0TDEwIDE2LjIwNEwxNS40NDUgMTkuODM0QzE1LjYxNTQgMTkuOTQ3MSAxNS44MTYyIDIwLjAwNTMgMTYuMDIwNyAyMC4wMDA4QzE2LjIyNTEgMTkuOTk2MyAxNi40MjMyIDE5LjkyOTMgMTYuNTg4NCAxOS44MDg5QzE2Ljc1MzYgMTkuNjg4NCAxNi44NzggMTkuNTIwMyAxNi45NDQ4IDE5LjMyN0MxNy4wMTE2IDE5LjEzMzggMTcuMDE3NiAxOC45MjQ3IDE2Ljk2MiAxOC43MjhMMTUuMTMzIDEyLjMyOEwxOS42NjkgOC4yNDU5N0MxOS45NjYgNy45Nzc5NyAyMC4wNzUgNy41NTk5NyAxOS45NDcgNy4xODA5N1oiIGZpbGw9IiNmZmRkNTkiLz4KPC9zdmc+';

/**
 * Convert image file to base64 data URL
 * @param imagePath - Path to the image file relative to public folder (e.g., 'icons/EtherLogo.png')
 * @returns Base64 data URL string
 */
const imageToBase64 = (imagePath: string): string => {
  try {
    // __dirname is src/utils/generatePDF
    // Go up 3 levels to get to project root, then to public folder
    const projectRoot = path.join(__dirname, '../../../../');
    const fullPath = path.join(projectRoot, 'public', imagePath);
    const imageBuffer = fs.readFileSync(fullPath);
    const ext = path.extname(imagePath).toLowerCase();

    let mimeType = 'image/png';
    if (ext === '.svg') mimeType = 'image/svg+xml';
    else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
    else if (ext === '.gif') mimeType = 'image/gif';

    const base64 = imageBuffer.toString('base64');
    return `data:${mimeType};base64,${base64}`;
  } catch (error) {
    console.error(`Error converting image to base64: ${imagePath}`, error);
    // Return empty string or a placeholder if image not found
    return '';
  }
};

/**
 * Load an SVG from public folder and return a base64 data URL with fill set to the given color.
 * Only replaces hex fills (e.g. #7A5AF8), leaving fill="none" unchanged.
 * Used so icons match the text color (e.g. section banner, subject banners).
 */
const svgToBase64DataUrl = (imagePath: string, fillHex: string): string => {
  try {
    const projectRoot = path.join(__dirname, '../../../../');
    const fullPath = path.join(projectRoot, 'public', imagePath);
    let svg = fs.readFileSync(fullPath, 'utf-8');
    svg = svg.replace(/fill="#[0-9A-Fa-f]+"/gi, `fill="${fillHex}"`);
    const base64 = Buffer.from(svg).toString('base64');
    return `data:image/svg+xml;base64,${base64}`;
  } catch (error) {
    console.error(`Error loading SVG for base64: ${imagePath}`, error);
    return '';
  }
};

interface ReportData {
  school: string;
  student: {
    name: string;
    grade: string;
    curriculum: string;
    week: string;
  };
  weekAtAGlance: {
    timeSpent: string;
    overallAverage: string;
    quizStreak: string;
    status: string;
    remarks: string;
  };
  performanceSnapshot: Array<{
    subject: string;
    lastWeek: string;
    currentWeek: string;
    change: string;
    status: string;
  }>;
  detailedActivity: Record<
    string,
    Array<{
      score?: number;
      mode?: string;
      quizzes?: Array<{
        quizName: string;
        score: string;
        time: string;
      }>;
    }>
  >;
}

const generatePerformanceSnapshotRows = (
  performanceSnapshot: ReportData['performanceSnapshot']
): string => {
  return performanceSnapshot
    .map((subject, index) => {
      const changeValue = parseFloat(subject.change.replace(/[+%]/g, ''));
      const isNegative = changeValue < 0;
      const isLastRow = index === performanceSnapshot.length - 1;

      const changeClass = isLastRow
        ? isNegative
          ? 'change-negative-last-row'
          : 'change-positive-last-row'
        : isNegative
          ? 'change-negative'
          : 'change-positive';

      const rowClass =
        index % 2 === 0 ? 'table-row-even' : 'table-row-alternate';
      const cellClass = isLastRow ? 'table-cell-last-row' : 'table-cell';
      const firstCellClass = isLastRow
        ? 'table-cell-first-last-row'
        : 'table-cell-first';
      const statusCellClass = isLastRow
        ? 'status-cell-last-row'
        : 'status-cell';

      const statusBadgeClass = isNegative
        ? 'status-badge-negative'
        : 'status-badge-positive';
      const statusBulletClass = isNegative
        ? 'status-bullet-negative'
        : 'status-bullet-positive';
      const statusTextClass = isNegative
        ? 'status-badge-text-negative'
        : 'status-badge-text-positive';

      return `
			<div class="table-row ${rowClass}">
				<div class="${firstCellClass}">${subject.subject}</div>
				<div class="${cellClass}">${subject.lastWeek}</div>
				<div class="${cellClass}">${subject.currentWeek}</div>
				<div class="${changeClass}">${subject.change}</div>
				<div class="${statusCellClass}">
					<div class="status-badge-container ${statusBadgeClass}">
						<div class="status-bullet ${statusBulletClass}"></div>
						<span class="${statusTextClass}">${subject.status}</span>
					</div>
				</div>
			</div>
		`;
    })
    .join('');
};

type ActivityRow = {
  subject: string;
  mode: string;
  quizName: string;
  score: string;
  time: string;
  change: number;
  isPositive: boolean;
};

type SubjectSection = {
  subject: string;
  changeValue: number;
  isPositive: boolean;
  rows: ActivityRow[];
};

const ACTIVITY_ROWS_PER_PAGE = 15;

const renderActivityRows = (rows: ActivityRow[]): string => {
  let previousMode: string | null = null;
  let modeGroupColorIndex = 0; // Track color alternation by mode group

  return rows
    .map((row, index) => {
      const isLastRow = index === rows.length - 1;
      const cellClass = isLastRow
        ? 'activity-table-cell-last-row'
        : 'activity-table-cell';
      const lastCellClass = isLastRow
        ? 'activity-table-cell-last-last-row'
        : 'activity-table-cell-last';

      // Check if mode has changed or if this is the first row
      const shouldShowMode = previousMode === null || row.mode !== previousMode;

      // If mode changed, switch the color for the new mode group
      if (shouldShowMode && previousMode !== null) {
        modeGroupColorIndex = (modeGroupColorIndex + 1) % 2;
      }

      previousMode = row.mode;

      // Apply the same color to all rows in the current mode group
      const rowClass =
        modeGroupColorIndex === 0
          ? 'activity-table-row-even'
          : 'activity-table-row-alternate';

      // Determine mode cell classes based on whether mode should be shown
      let modeCellClass: string;
      let modeColorClass: string = '';
      let modeContent: string = '';

      if (shouldShowMode) {
        // Show mode for first entry of each mode group
        modeCellClass = isLastRow
          ? 'activity-mode-cell-merged-last'
          : 'activity-mode-cell-merged';

        // Set color class based on mode
        if (row.mode === 'Daily Practice') {
          modeColorClass = 'activity-mode-cell-merged-daily-practice';
        } else if (row.mode === 'Unit Test') {
          modeColorClass = 'activity-mode-cell-merged-unit-test';
        } else {
          modeColorClass = 'activity-mode-cell-merged-practice-mode';
        }

        modeContent = `<span style="font-size: 15px; font-weight: bold;">${row.mode}</span>`;
      } else {
        // Use empty cell for subsequent entries of the same mode
        modeCellClass = isLastRow
          ? 'activity-mode-cell-empty-last'
          : 'activity-mode-cell-empty';
        modeContent = ''; // Empty content
      }

      return `
        <div class="activity-table-row ${rowClass}">
          <div class="${modeCellClass} ${modeColorClass}">
            ${modeContent}
          </div>
          <div class="${cellClass}" style="justify-content: flex-start; word-wrap: break-word; overflow-wrap: break-word; word-break: break-word;">
            <div class="activity-quiz-name-container">
              <div class="activity-bullet"></div>
              <span style="font-size: 15px; word-wrap: break-word; overflow-wrap: break-word; word-break: break-word;">${row.quizName}</span>
            </div>
          </div>
          <div class="${cellClass}" style="font-size: 15px; justify-content: center;">${row.score}</div>
          <div class="${lastCellClass}" style="font-size: 15px; justify-content: center;">${row.time}</div>
        </div>
      `;
    })
    .join('');
};

/**
 * Renders a section banner (like "Daily Activity", "This Week at a Glance", etc.)
 */
const renderSectionBanner = (title: string, starIcon: string): string => {
  return `
    <div class="section-banner">
      <img
        src="${starIcon}"
        alt="Star"
        class="section-banner-icon"
      />
      <span class="section-banner-text">${title}</span>
    </div>
  `;
};

/** Text colors for subject banners to match icon (from GenerateReport.html) */
const SUBJECT_BANNER_COLOR_NEGATIVE = '#ec4899';
const SUBJECT_BANNER_COLOR_POSITIVE = '#16a34a';

/**
 * Renders a subject banner with change information.
 * Uses bill.svg for the icon, colored to match the subject text (positive green / negative pink).
 */
const renderSubjectBanner = (
  subject: string,
  changeValue: number,
  isPositive: boolean,
  billIconNegativeUrl: string,
  billIconPositiveUrl: string
): string => {
  const changeText = isPositive
    ? `Up ${Math.abs(changeValue)}% from last week`
    : `Down ${Math.abs(changeValue)}% from last week`;
  const iconUrl = isPositive ? billIconPositiveUrl : billIconNegativeUrl;

  return `
    <div class="subject-banner ${isPositive ? 'subject-banner-positive' : ''}">
      <img src="${iconUrl}" alt="" class="subject-banner-icon" style="width:20px;height:20px;object-fit:contain;flex-shrink:0" />
      <span class="${isPositive ? 'subject-banner-text-positive' : 'subject-banner-text'}">${subject}</span>
      <div class="${isPositive ? 'subject-banner-separator-positive' : 'subject-banner-separator'}"></div>
      <span class="${isPositive ? 'subject-banner-change-positive' : 'subject-banner-change'}">${changeText}</span>
    </div>
  `;
};

/**
 * Renders a complete table with headers and rows
 * This ensures every page has table headers
 */
const renderActivityTable = (rows: ActivityRow[]): string => {
  return `
    <div class="activity-table">
      <div class="activity-table-header-row">
        <div class="activity-table-header-cell-first">Mode</div>
        <div class="activity-table-header-cell">Quiz Name</div>
        <div class="activity-table-header-cell">Score</div>
        <div class="activity-table-header-cell-last">Time</div>
      </div>
      ${renderActivityRows(rows)}
    </div>
  `;
};

/**
 * Ensures the static sections exist in the HTML template.
 * Some older S3 templates may miss these sections; this guard re-injects them.
 */
const ensureSummarySections = (html: string): string => {
  const weekAtAGlanceSection = `
      <!-- This Week at a Glance -->
      <div class="section">
        <div class="section-banner">
          <img src="{{starIconBase64}}" alt="This week at a glance" class="section-banner-icon" />
          <span class="section-banner-text">This Week at a Glance</span>
        </div>

        <!-- Metric Cards Row -->
        <div class="metric-cards-row">
          <!-- Time Spent Card -->
          <div class="metric-card-purple">
            <div class="metric-card-label">Time Spent on Platform</div>
            <div class="metric-card-value-purple">
              {{weekAtAGlance.timeSpent}}
            </div>
          </div>

          <!-- Overall Average Card -->
          <div class="metric-card-yellow">
            <div class="metric-card-label">Overall Average</div>
            <div class="metric-card-value-yellow">
              {{weekAtAGlance.overallAverage}}
            </div>
          </div>

          <!-- Quiz Streak Card -->
          <div class="metric-card-yellow">
            <div class="metric-card-label">Quiz Streak</div>
            <div class="metric-card-value-yellow">
              {{weekAtAGlance.quizStreak}}
            </div>
          </div>
        </div>

        <!-- Status Card -->
        <div class="status-card">
          <div class="status-indicator">
            <img
              src="{{starIconYellowBase64}}"
              alt="Star"
              class="status-star-icon"
            />
            <span class="status-text">{{weekAtAGlance.status}}</span>
            <img
              src="{{starIconYellowBase64}}"
              alt="Star"
              class="status-star-icon"
            />
          </div>
          <div class="status-remarks">{{weekAtAGlance.remarks}}</div>
        </div>
      </div>
  `;

  const performanceSnapshotSection = `
      <!-- Performance Snapshot -->
      <div class="section">
        <div class="section-banner">
          <img
            src="{{starIconBase64}}"
            alt="Star"
            class="section-banner-icon"
          />
          <span class="section-banner-text">Performance Snapshot</span>
        </div>
        <div class="table">
          <div class="table-header-row">
            <div class="table-header-cell-first">Subject</div>
            <div class="table-header-cell">Last Week</div>
            <div class="table-header-cell">Current Week</div>
            <div class="table-header-cell">Change</div>
            <div class="table-header-cell-last">Status</div>
          </div>
          {{performanceSnapshotRows}}
        </div>
      </div>
  `;

  let output = html;

  // Only insert sections if they don't exist in the template
  // This ensures they appear on the first page, right after student info
  const hasWeekAtAGlance = output.includes(WEEK_AT_A_GLANCE_MARKER);
  const hasPerformanceSnapshot = output.includes(PERFORMANCE_SNAPSHOT_MARKER);

  // If both sections already exist, return early
  if (hasWeekAtAGlance && hasPerformanceSnapshot) {
    return output;
  }

  // Find the insertion point: right after the student info section (info-cards-wrapper closes)
  // The pattern is: </div> (closes info-cards-container) </div> (closes info-cards-wrapper)
  // Then whitespace, then either a comment or closing div
  // We want to insert right after these two closing divs, before any existing sections

  // Pattern 1: After info-cards-wrapper, before a comment (sections might already exist)
  const afterStudentInfoPattern1 =
    /(<\/div>\s*<\/div>\s*)\s*(<!-- (?:This Week at a Glance|Performance Snapshot|Second Page))/;

  // Pattern 2: After info-cards-wrapper, before closing div of first page
  const afterStudentInfoPattern2 =
    /(<\/div>\s*<\/div>\s*)\s*(<\/div>\s*<!-- Second Page|<\/div>\s*{{detailedActivityPages}})/;

  if (afterStudentInfoPattern1.test(output)) {
    // We found the location after student info, before a comment
    if (!hasWeekAtAGlance && !hasPerformanceSnapshot) {
      // Insert both sections
      output = output.replace(
        afterStudentInfoPattern1,
        `$1\n${weekAtAGlanceSection}${performanceSnapshotSection}      $2`
      );
    } else if (!hasWeekAtAGlance) {
      // Insert only Week at a Glance before Performance Snapshot comment
      output = output.replace(
        /(<\/div>\s*<\/div>\s*)\s*(<!-- Performance Snapshot)/,
        `$1\n${weekAtAGlanceSection}      $2`
      );
    } else if (!hasPerformanceSnapshot) {
      // Insert Performance Snapshot after Week at a Glance section
      // Find where Week at a Glance section ends (closing div of the section)
      const weekAtAGlanceEndPattern =
        /(<!-- This Week at a Glance[\s\S]*?<\/div>\s*<\/div>\s*)\s*(<\/div>\s*<!-- (?:Performance Snapshot|Second Page))/;
      if (weekAtAGlanceEndPattern.test(output)) {
        output = output.replace(
          weekAtAGlanceEndPattern,
          `$1\n${performanceSnapshotSection}      $2`
        );
      } else {
        // Alternative: find end of Week at a Glance section more flexibly
        const altPattern =
          /(<!-- This Week at a Glance[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*)\s*(<\/div>\s*<!-- Second Page)/;
        if (altPattern.test(output)) {
          output = output.replace(
            altPattern,
            `$1\n${performanceSnapshotSection}      $2`
          );
        }
      }
    }
  } else if (afterStudentInfoPattern2.test(output)) {
    // Fallback: found end of student info, before page closing
    const sectionsToInsert =
      (!hasWeekAtAGlance ? weekAtAGlanceSection : '') +
      (!hasPerformanceSnapshot ? performanceSnapshotSection : '');
    if (sectionsToInsert) {
      output = output.replace(
        afterStudentInfoPattern2,
        `$1\n${sectionsToInsert}      $2`
      );
    }
  }

  return output;
};

const buildSubjectSections = (
  detailedActivity: ReportData['detailedActivity']
): SubjectSection[] => {
  return Object.entries(detailedActivity).map(([subject, modes]) => {
    const actualModes = modes.filter(modeGroup => modeGroup.mode);
    const scoreChange = modes[0]?.score ?? 0;
    const isPositive = scoreChange > 0;
    const rows: ActivityRow[] = [];

    actualModes.forEach(modeGroup => {
      modeGroup.quizzes?.forEach(quiz => {
        rows.push({
          subject,
          mode: modeGroup.mode!,
          quizName: quiz.quizName,
          score: quiz.score,
          time: quiz.time,
          change: scoreChange,
          isPositive,
        });
      });
    });

    return {
      subject,
      changeValue: scoreChange,
      isPositive,
      rows,
    };
  });
};

/**
 * Generates paginated detailed activity pages with exactly 15 rows per page.
 * Each page includes:
 * - Full table headers
 * - Subject banner (only when starting a new subject)
 * - Exactly 15 data rows (or remaining rows if less than 15)
 */
const generateDetailedActivityPages = (
  detailedActivity: ReportData['detailedActivity'],
  starIcon: string,
  billIconNegativeUrl: string,
  billIconPositiveUrl: string
): string => {
  const sections = buildSubjectSections(detailedActivity).filter(
    section => section.rows.length > 0
  );
  if (sections.length === 0) return '';

  // Flatten all rows with subject metadata for easier pagination
  type RowWithMetadata = ActivityRow & {
    subject: string;
    changeValue: number;
    isPositive: boolean;
  };

  const allRows: RowWithMetadata[] = [];
  sections.forEach(section => {
    section.rows.forEach(row => {
      allRows.push({
        ...row,
        subject: section.subject,
        changeValue: section.changeValue,
        isPositive: section.isPositive,
      });
    });
  });

  if (allRows.length === 0) return '';

  const pages: string[] = [];
  let currentPageStartIndex = 0;
  let isFirstPage = true; // Track if this is the first detailed activity page

  // Track which subjects have already had their banners shown
  // This ensures each subject banner appears only once
  const subjectsWithBannersShown = new Set<string>();

  while (currentPageStartIndex < allRows.length) {
    // Build page content - may contain multiple subject sections
    const pageContent: string[] = [];
    let currentPageRowCount = 0;
    let index = currentPageStartIndex;
    let currentSubject: string | null = null;
    let currentSubjectRows: RowWithMetadata[] = [];

    // Add "Daily Activity" heading on the first page only
    if (isFirstPage) {
      pageContent.push(renderSectionBanner('Daily Activity', starIcon));
      isFirstPage = false;
    }

    // Process rows for this page
    while (
      index < allRows.length &&
      currentPageRowCount < ACTIVITY_ROWS_PER_PAGE
    ) {
      const row = allRows[index];
      const isNewSubject =
        currentSubject === null || row.subject !== currentSubject;

      if (isNewSubject) {
        // If we have rows from previous subject, render them first
        if (currentSubjectRows.length > 0) {
          pageContent.push(renderActivityTable(currentSubjectRows));
          currentPageRowCount += currentSubjectRows.length;
          currentSubjectRows = [];
        }

        // Check if we have space left on the page
        if (currentPageRowCount >= ACTIVITY_ROWS_PER_PAGE) {
          // No space left, break to start new page
          break;
        }

        // Start new subject - show banner only if we haven't shown it before
        if (!subjectsWithBannersShown.has(row.subject)) {
          pageContent.push(
            renderSubjectBanner(
              row.subject,
              row.changeValue,
              row.isPositive,
              billIconNegativeUrl,
              billIconPositiveUrl
            )
          );
          subjectsWithBannersShown.add(row.subject);
        }
        currentSubject = row.subject;
      }

      // Check if adding this row would exceed the page limit
      const wouldExceed =
        currentPageRowCount + currentSubjectRows.length >=
        ACTIVITY_ROWS_PER_PAGE;
      if (wouldExceed && currentSubjectRows.length > 0) {
        // Render current subject's rows that fit on this page
        const rowsToRender = currentSubjectRows.slice(
          0,
          ACTIVITY_ROWS_PER_PAGE - currentPageRowCount
        );
        pageContent.push(renderActivityTable(rowsToRender));
        currentPageRowCount += rowsToRender.length;
        // Keep remaining rows for next page (they'll be handled in next iteration)
        currentSubjectRows = currentSubjectRows.slice(rowsToRender.length);
        break;
      }

      // Add row to current subject's collection
      currentSubjectRows.push(row);
      index++;
    }

    // Render any remaining rows from the last subject if we have space
    if (
      currentSubjectRows.length > 0 &&
      currentPageRowCount < ACTIVITY_ROWS_PER_PAGE
    ) {
      const remainingSpace = ACTIVITY_ROWS_PER_PAGE - currentPageRowCount;
      const rowsToRender = currentSubjectRows.slice(0, remainingSpace);
      if (rowsToRender.length > 0) {
        pageContent.push(renderActivityTable(rowsToRender));
        currentPageRowCount += rowsToRender.length;
        // Keep remaining rows for next page
        currentSubjectRows = currentSubjectRows.slice(rowsToRender.length);
      }
    }

    // Only create page if we have content
    if (pageContent.length > 0) {
      pages.push(`
        <div class="page detailed-activity-page">
          <div class="activity-section">
            ${pageContent.join('')}
          </div>
        </div>
      `);
    }

    // Update for next iteration
    if (currentSubjectRows.length > 0) {
      // We have leftover rows from current subject - continue on next page
      // Don't show banner again since it was already shown
      currentPageStartIndex = index - currentSubjectRows.length; // Go back to start of leftover rows
    } else {
      currentPageStartIndex = index;
    }
  }

  return pages.join('');
};

export const populateHTMLTemplate = async (
  reportData: ReportData,
  baseUrl: string = ''
): Promise<string> => {
  const bucketName =
    process.env.AWS_S3_BUCKET_NAME || 'ether-elevate-internal-storage';
  const s3Key = 'static/GenerateReport.html';
  const templatePath = path.join(__dirname, 'GenerateReport.html');
  const preferLocal =
    process.env.USE_LOCAL_REPORT_TEMPLATE === 'true' ||
    (process.env.NODE_ENV === 'local' && fs.existsSync(templatePath));

  let html: string;

  if (preferLocal && fs.existsSync(templatePath)) {
    html = fs.readFileSync(templatePath, 'utf-8');
    console.log('Using local report template: GenerateReport.html');
  } else {
    try {
      const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: s3Key,
      });
      const response = await s3Client.send(command);
      if (!response.Body) {
        throw new Error('Empty response body from S3');
      }
      const chunks: Uint8Array[] = [];
      for await (const chunk of response.Body as any) {
        chunks.push(chunk);
      }
      html = Buffer.concat(chunks).toString('utf-8');
      console.log('Using S3 report template: static/GenerateReport.html');
    } catch (s3Error) {
      console.error('Error fetching HTML template from S3:', s3Error);
      if (fs.existsSync(templatePath)) {
        html = fs.readFileSync(templatePath, 'utf-8');
        console.log('Fallback: using local report template after S3 failure');
      } else {
        throw new Error(
          'Failed to load template from S3 and no local file found'
        );
      }
    }
  }

  // Normalize so both local and S3 templates render without emojis (🏫, 📄 etc.)
  html = normalizeTemplateForIcons(html);

  // Remove any "Detailed Activity" heading/banner from the template
  // This removes section banners that contain "Detailed Activity" text
  // NOTE: "This Week at a Glance" and "Performance Snapshot" sections are preserved
  html = html.replace(
    /<div class="section-banner">[\s\S]*?<span class="section-banner-text">Detailed Activity<\/span>[\s\S]*?<\/div>/gi,
    ''
  );
  html = html.replace(
    /<div class="section-banner">[\s\S]*?<span class="section-banner-text">Detailed activity<\/span>[\s\S]*?<\/div>/gi,
    ''
  );

  // Generate dynamic sections
  // NOTE: "This Week at a Glance" and "Performance Snapshot" sections with their
  // headings and tables are preserved in the template and populated below
  const performanceSnapshotRows = generatePerformanceSnapshotRows(
    reportData.performanceSnapshot
  );
  // note.svg for "Weekly Progress Report" header button (used as-is)
  const noteIconReportButtonBase64 = imageToBase64('icons/note.svg');
  // bill.svg for each subject banner, colored to match subject text (negative #ec4899 / positive #16a34a)
  const billIconNegative = svgToBase64DataUrl(
    'icons/bill.svg',
    SUBJECT_BANNER_COLOR_NEGATIVE
  );
  const billIconPositive = svgToBase64DataUrl(
    'icons/bill.svg',
    SUBJECT_BANNER_COLOR_POSITIVE
  );
  const detailedActivityPages = generateDetailedActivityPages(
    reportData.detailedActivity,
    starIconBase64,
    billIconNegative,
    billIconPositive
  );

  // Ensure summary sections are present even if missing in the template fetched from S3
  html = ensureSummarySections(html);

  // Replace placeholders
  html = html.replace(/\{\{school\}\}/g, reportData.school);

  // For PDF generation, use base64 encoded images to ensure they work offline
  // For HTML preview via API, use HTTP URLs if baseUrl is provided
  let logoUrl: string;
  let studentIconUrl: string;
  let gradeIconUrl: string;
  let curriculumIconUrl: string;
  let weekIconUrl: string;
  let schoolIconUrl: string;

  if (baseUrl) {
    // API mode: use HTTP URLs
    logoUrl = `${baseUrl}/icons/EtherLogo.png`;
    studentIconUrl = `${baseUrl}/icons/teacher.png`;
    gradeIconUrl = `${baseUrl}/icons/user-tag.png`;
    curriculumIconUrl = `${baseUrl}/icons/teacher.png`;
    weekIconUrl = `${baseUrl}/icons/bill.png`;
    schoolIconUrl = `${baseUrl}/icons/courthouse.svg`;
  } else {
    // Local PDF generation: use base64 encoded images
    logoUrl = imageToBase64('icons/EtherLogo.png');
    studentIconUrl = imageToBase64('icons/teacher.png');
    gradeIconUrl = imageToBase64('icons/user-tag.png');
    curriculumIconUrl = imageToBase64('icons/teacher.png');
    weekIconUrl = imageToBase64('icons/bill.png');
    schoolIconUrl = imageToBase64('icons/courthouse.svg');
  }

  html = html.replace(/\{\{logoUrl\}\}/g, logoUrl);
  html = html.replace(/\{\{studentIconUrl\}\}/g, studentIconUrl);
  html = html.replace(/\{\{gradeIconUrl\}\}/g, gradeIconUrl);
  html = html.replace(/\{\{curriculumIconUrl\}\}/g, curriculumIconUrl);
  html = html.replace(/\{\{weekIconUrl\}\}/g, weekIconUrl);
  html = html.replace(/\{\{schoolIconUrl\}\}/g, schoolIconUrl);

  html = html.replace(/\{\{starIconBase64\}\}/g, starIconBase64);
  html = html.replace(/\{\{starIconYellowBase64\}\}/g, starIconYellowBase64);
  html = html.replace(
    /\{\{noteIconReportButtonBase64\}\}/g,
    noteIconReportButtonBase64
  );

  html = html.replace(/\{\{student\.name\}\}/g, reportData.student.name);
  html = html.replace(/\{\{student\.grade\}\}/g, reportData.student.grade);
  html = html.replace(
    /\{\{student\.curriculum\}\}/g,
    reportData.student.curriculum
  );
  html = html.replace(/\{\{student\.week\}\}/g, reportData.student.week);

  html = html.replace(
    /\{\{weekAtAGlance\.timeSpent\}\}/g,
    reportData.weekAtAGlance.timeSpent
  );
  html = html.replace(
    /\{\{weekAtAGlance\.overallAverage\}\}/g,
    reportData.weekAtAGlance.overallAverage
  );
  html = html.replace(
    /\{\{weekAtAGlance\.quizStreak\}\}/g,
    reportData.weekAtAGlance.quizStreak
  );
  html = html.replace(
    /\{\{weekAtAGlance\.status\}\}/g,
    reportData.weekAtAGlance.status
  );
  html = html.replace(
    /\{\{weekAtAGlance\.remarks\}\}/g,
    reportData.weekAtAGlance.remarks
  );

  html = html.replace(
    /\{\{performanceSnapshotRows\}\}/g,
    performanceSnapshotRows
  );
  // Replace detailed activity once; avoid duplicate rendering if both placeholders exist
  const hasNewPlaceholder = html.includes('{{detailedActivityPages}}');
  const hasLegacyPlaceholder = html.includes('{{detailedActivitySections}}');

  if (hasNewPlaceholder) {
    html = html.replace(
      /\{\{detailedActivityPages\}\}/g,
      detailedActivityPages
    );
  }

  if (hasLegacyPlaceholder && !hasNewPlaceholder) {
    html = html.replace(
      /\{\{detailedActivitySections\}\}/g,
      detailedActivityPages
    );
  }

  // If both placeholders were present, strip the legacy one to avoid duplication
  if (hasLegacyPlaceholder && hasNewPlaceholder) {
    html = html.replace(/\{\{detailedActivitySections\}\}/g, '');
  }

  return html;
};
