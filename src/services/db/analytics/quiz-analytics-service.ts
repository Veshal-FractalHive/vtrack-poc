import util from 'util';
import moment from 'moment';
import mongoose from 'mongoose';
import logger from '../../../config/logger.js';
import Quiz from '../../../models/db/quiz-model.js';
import StudentAttempt from '../../../models/db/student-attempts-model.js';
import { QUIZ_MODE, QUIZ_STATUS } from '../../../utils/constants/quiz.js';
import { STUDENT_ATTEMPT_STATUS } from '../../../utils/constants/question.js';
import type { AnalyticsFiltersBody } from '../../../validations/analytics-validation.js';
import { getUniqueAttemptedQuizCount } from './student-attempt-count-service.js';

export type GradeDivisionPair = { grade: string; division: string };

/** Per-class allowed quiz `metaData.subject` values (subject-teacher mode). */
export type GradeDivisionSubjectSlice = {
  grade: string;
  division: string;
  subjects: string[];
};

export type QuizAnalyticsScope = {
  school: string;
  curriculum: string;
  grade: string;
  division: string[];
  /** When set, quiz `metaData` must match one of these grade+division pairs (subject-teacher mode). */
  gradeDivisionPairs?: GradeDivisionPair[];
  /**
   * When set, each quiz must match one branch: that grade+division AND subject in that class’s list.
   * Used with subject-teacher mode so a subject taught only in 5A does not count quizzes in 1A.
   */
  gradeDivisionSubjectSlices?: GradeDivisionSubjectSlice[];
  startDate?: string;
  endDate?: string;
  subjects: string[];
  quizIds: string[];
  modes: string[];
  status: string[];
  createdByEtherId?: string;
  teacherEtherIds: string[];
  /**
   * Class-teacher holistic view: include quizzes from all teachers for this class/subject slice.
   * When true, `userInfo.createdBy` is not applied even if `createdByEtherId` is set.
   */
  omitQuizCreatorFilter?: boolean;
  studentEtherId?: string;
};

export type AnalyticsFiltersBodyInput = Omit<
  Partial<AnalyticsFiltersBody>,
  'teacherEtherIds'
> & {
  teacherEtherIds?: string[];
  teacherAnalysisMode?: 'class' | 'subject';
};

/** Teacher dashboards only count approved quizzes unless the client passes explicit statuses. */
function teacherAnalyticsQuizStatus(
  bodyStatus: string[] | undefined
): string[] {
  const s = bodyStatus ?? [];
  return s.length > 0 ? s : [QUIZ_STATUS.APPROVED];
}

export function buildQuizAnalyticsScope(
  role: 'teacher' | 'admin',
  user: {
    school: string;
    curriculum?: string;
    etherId: string;
    classes?: { grade: string; division: string }[];
  },
  body: AnalyticsFiltersBodyInput
): QuizAnalyticsScope {
  const school = body.school ?? user.school;
  const curriculum = body.curriculum ?? user.curriculum ?? '';
  const grade = body.grade ?? user.classes?.[0]?.grade ?? '';
  const division =
    Array.isArray(body.division) && body.division.length > 0
      ? body.division
      : user.classes?.[0]?.division
        ? [user.classes[0].division]
        : [];
  const subjects = body.subjects ?? [];
  const quizIds = body.quizIds ?? [];
  const modes = body.modes ?? [];
  const status =
    role === 'teacher'
      ? teacherAnalyticsQuizStatus(body.status)
      : (body.status ?? []);
  const createdByEtherId = role === 'teacher' ? user.etherId : undefined;
  const teacherEtherIds = role === 'admin' ? (body.teacherEtherIds ?? []) : [];

  return {
    school,
    curriculum,
    grade,
    division,
    startDate: body.startDate,
    endDate: body.endDate,
    subjects,
    quizIds,
    modes,
    status,
    createdByEtherId,
    teacherEtherIds,
  };
}

type TeacherClassRow = {
  subjects?: string[];
  grade: string;
  division: string;
  isClassTeacher?: boolean;
};

/** Merge Ether `classes` + `classTeacherFor` so class-teacher rows are not dropped. */
function mergeTeacherClassRows(user: {
  classes?: TeacherClassRow[];
  classTeacherFor?: TeacherClassRow[];
}): {
  grade: string;
  division: string;
  subjects: Set<string>;
  isClassTeacher: boolean;
}[] {
  type M = {
    grade: string;
    division: string;
    subjects: Set<string>;
    isClassTeacher: boolean;
  };
  const map = new Map<string, M>();
  const bump = (cls: TeacherClassRow, forceClassTeacher: boolean) => {
    if (!cls.grade?.trim() || !cls.division?.trim()) return;
    const grade = cls.grade.trim();
    const division = cls.division.trim();
    const key = `${grade}|${division}`;
    let m = map.get(key);
    if (!m) {
      m = {
        grade,
        division,
        subjects: new Set<string>(),
        isClassTeacher: false,
      };
      map.set(key, m);
    }
    m.isClassTeacher =
      m.isClassTeacher || forceClassTeacher || cls.isClassTeacher === true;
    for (const s of cls.subjects ?? []) {
      if (s?.trim()) m.subjects.add(s.trim());
    }
  };
  for (const c of user.classTeacherFor ?? []) {
    bump(c, true);
  }
  for (const c of user.classes ?? []) {
    bump(c, false);
  }
  return [...map.values()];
}

/** Canonical subjects used for subject-teacher quiz-card metrics (Ether + quiz meta). */
const SUBJECT_TEACHER_CANONICAL = [
  'science',
  'english',
  'mathematics',
  'social studies',
] as const;

function normalizeEtherSubjectToCanonical(raw: string): string | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  if (
    t.includes('social studies') ||
    t === 'geography' ||
    t === 'history' ||
    t.includes('evs')
  ) {
    return 'social studies';
  }
  if (
    t.includes('mathematics') ||
    t === 'math' ||
    t.startsWith('math ') ||
    t === 'maths'
  ) {
    return 'mathematics';
  }
  if (t.includes('english')) return 'english';
  if (t === 'science' || (t.includes('science') && !t.includes('social'))) {
    return 'science';
  }
  return null;
}

function quizMetaSubjectsForCanonical(canonical: string): string[] {
  switch (canonical) {
    case 'science':
      return ['Science'];
    case 'english':
      return ['English'];
    case 'mathematics':
      return ['Mathematics', 'Math'];
    case 'social studies':
      return ['Social Studies', 'Geography', 'History', 'EVS'];
    default:
      return [];
  }
}

/** All `metaData.subject` values used for core subjects (class-teacher holistic filter). */
function allCoreQuizMetaSubjects(): string[] {
  const s = new Set<string>();
  for (const c of SUBJECT_TEACHER_CANONICAL) {
    for (const m of quizMetaSubjectsForCanonical(c)) {
      s.add(m);
    }
  }
  return [...s];
}

/**
 * Class-teacher mode (`teacherAnalysisMode: class` + class-teacher flag):
 * one homeroom class, all core subjects, all teachers' published quizzes (no `createdBy` filter).
 */
export function buildClassTeacherHolisticScope(
  user: {
    school: string;
    curriculum?: string;
    etherId: string;
    classes?: TeacherClassRow[];
    classTeacherFor?: TeacherClassRow[];
    isClassTeacher?: boolean;
  },
  body: AnalyticsFiltersBodyInput
): QuizAnalyticsScope | null {
  const isClassTeacher =
    user.isClassTeacher === true || (user.classTeacherFor?.length ?? 0) > 0;
  if (!isClassTeacher) {
    return null;
  }

  let grade = body.grade?.trim() || '';
  let division: string[] =
    Array.isArray(body.division) && body.division.length > 0
      ? body.division.map(d => d.trim()).filter(Boolean)
      : [];

  if (!grade || division.length === 0) {
    const ct = user.classTeacherFor?.find(
      c => c.grade?.trim() && c.division?.trim()
    );
    if (ct) {
      grade = ct.grade.trim();
      division = [ct.division.trim()];
    } else {
      const m = mergeTeacherClassRows(user).find(r => r.isClassTeacher);
      if (m) {
        grade = m.grade;
        division = [m.division];
      }
    }
  }

  if (!grade || division.length === 0) {
    return null;
  }

  let subjects = allCoreQuizMetaSubjects();
  const bodySubjects = body.subjects ?? [];
  if (bodySubjects.length > 0) {
    const allowed = new Set(subjects);
    subjects = bodySubjects.filter(s => allowed.has(s));
  }
  if (subjects.length === 0) {
    subjects = allCoreQuizMetaSubjects();
  }

  return {
    school: user.school,
    curriculum: user.curriculum ?? '',
    grade,
    division,
    startDate: body.startDate,
    endDate: body.endDate,
    subjects,
    quizIds: body.quizIds ?? [],
    modes: body.modes ?? [],
    status: teacherAnalyticsQuizStatus(body.status),
    omitQuizCreatorFilter: true,
    teacherEtherIds: [],
  };
}

/**
 * Scope for teacher quiz-card metrics when `teacherAnalysisMode` is `subject`:
 * all grade/division pairs where the teacher teaches an allowed core subject,
 * and quiz `metaData.subject` values that match those subjects (incl. Geography/History → Social Studies bucket).
 */
export function buildSubjectTeacherQuizCardScope(
  user: {
    school: string;
    curriculum?: string;
    etherId: string;
    classes?: TeacherClassRow[];
    classTeacherFor?: TeacherClassRow[];
  },
  body: AnalyticsFiltersBodyInput
): { scope: QuizAnalyticsScope; gradeDivisionPairs: GradeDivisionPair[] } {
  const school = user.school;
  const curriculum = user.curriculum ?? '';
  const mergedRows = mergeTeacherClassRows(user);
  const sliceMap = new Map<
    string,
    { grade: string; division: string; subjects: Set<string> }
  >();
  const canonicalSet = new Set<string>();
  const requestedGrade = body.grade?.trim() ?? '';
  const requestedDivisions = new Set(
    (body.division ?? []).map(d => d.trim()).filter(Boolean)
  );
  const requestedCanonicalSubjects = new Set<string>();
  for (const subj of body.subjects ?? []) {
    const canonical = normalizeEtherSubjectToCanonical(subj);
    if (
      canonical &&
      (SUBJECT_TEACHER_CANONICAL as readonly string[]).includes(canonical)
    ) {
      requestedCanonicalSubjects.add(canonical);
    }
  }

  for (const row of mergedRows) {
    if (requestedGrade && row.grade !== requestedGrade) {
      continue;
    }
    if (requestedDivisions.size > 0 && !requestedDivisions.has(row.division)) {
      continue;
    }

    const canonicalFromRow = new Set<string>();
    for (const subj of row.subjects) {
      const c = normalizeEtherSubjectToCanonical(subj);
      if (c && (SUBJECT_TEACHER_CANONICAL as readonly string[]).includes(c)) {
        canonicalFromRow.add(c);
      }
    }
    if (requestedCanonicalSubjects.size > 0) {
      for (const c of [...canonicalFromRow]) {
        if (!requestedCanonicalSubjects.has(c)) {
          canonicalFromRow.delete(c);
        }
      }
    }
    // Subject-teacher mode: only classes where Ether lists at least one allowed subject for this teacher.
    // (Class-teacher “all subjects in one class” uses `teacherAnalysisMode: class` + holistic scope.)
    if (canonicalFromRow.size === 0) {
      continue;
    }
    const rowMetaSubjects = new Set<string>();
    for (const c of canonicalFromRow) {
      for (const m of quizMetaSubjectsForCanonical(c)) {
        rowMetaSubjects.add(m);
      }
    }
    const key = `${row.grade}|${row.division}`;
    let sliceEntry = sliceMap.get(key);
    if (!sliceEntry) {
      sliceEntry = {
        grade: row.grade,
        division: row.division,
        subjects: new Set<string>(),
      };
      sliceMap.set(key, sliceEntry);
    }
    for (const m of rowMetaSubjects) {
      sliceEntry.subjects.add(m);
    }
    for (const c of canonicalFromRow) {
      canonicalSet.add(c);
    }
  }

  const metaSubjects = new Set<string>();
  for (const c of canonicalSet) {
    for (const m of quizMetaSubjectsForCanonical(c)) {
      metaSubjects.add(m);
    }
  }

  let subjects = [...metaSubjects];
  const bodySubjects = body.subjects ?? [];
  if (bodySubjects.length > 0) {
    const allowed = new Set(subjects);
    subjects = bodySubjects.filter(s => allowed.has(s));
  }

  const allowedAfterBodyFilter = new Set(subjects);
  const gradeDivisionSubjectSlices: GradeDivisionSubjectSlice[] = [];
  for (const entry of sliceMap.values()) {
    const sliceSubjects =
      bodySubjects.length > 0
        ? [...entry.subjects].filter(s => allowedAfterBodyFilter.has(s))
        : [...entry.subjects];
    if (sliceSubjects.length === 0) {
      continue;
    }
    gradeDivisionSubjectSlices.push({
      grade: entry.grade,
      division: entry.division,
      subjects: sliceSubjects,
    });
  }

  const gradeDivisionPairs: GradeDivisionPair[] =
    gradeDivisionSubjectSlices.map(({ grade, division }) => ({
      grade,
      division,
    }));

  const scope: QuizAnalyticsScope = {
    school,
    curriculum,
    grade: '',
    division: [],
    gradeDivisionPairs,
    gradeDivisionSubjectSlices,
    startDate: body.startDate,
    endDate: body.endDate,
    subjects,
    quizIds: body.quizIds ?? [],
    modes: body.modes ?? [],
    status: teacherAnalyticsQuizStatus(body.status),
    createdByEtherId: user.etherId,
    omitQuizCreatorFilter: false,
    teacherEtherIds: [],
  };

  return { scope, gradeDivisionPairs };
}

export type TeacherAnalyticsScopeResolution =
  | {
      ok: true;
      scope: QuizAnalyticsScope;
      /** Set only when `teacherAnalysisMode` is `subject` (enrollment across classes). */
      gradeDivisionPairs?: GradeDivisionPair[];
    }
  | { ok: false; reason: 'subject_scope_empty' };

/**
 * Resolves quiz analytics scope for teacher endpoints (class vs subject mode).
 * - `class` + class teacher → holistic class, all core subjects, no creator filter.
 * - `class` + not class teacher → teacher’s quizzes, single class from body/user.
 * - `subject` → teacher’s subjects across all assigned classes (Ether).
 */
export function resolveTeacherAnalyticsScope(
  user: {
    school: string;
    curriculum?: string;
    etherId: string;
    classes?: TeacherClassRow[];
    classTeacherFor?: TeacherClassRow[];
    isClassTeacher?: boolean;
  },
  body: AnalyticsFiltersBodyInput
): TeacherAnalyticsScopeResolution {
  const mode = body.teacherAnalysisMode ?? 'class';
  if (mode === 'subject') {
    const { scope, gradeDivisionPairs } = buildSubjectTeacherQuizCardScope(
      user,
      body
    );
    if (
      gradeDivisionPairs.length === 0 ||
      scope.subjects.length === 0 ||
      (scope.gradeDivisionSubjectSlices?.length ?? 0) === 0
    ) {
      return { ok: false, reason: 'subject_scope_empty' };
    }
    return { ok: true, scope, gradeDivisionPairs };
  }
  const holistic = buildClassTeacherHolisticScope(user, body);
  if (holistic) {
    return { ok: true, scope: holistic };
  }
  return {
    ok: true,
    scope: buildQuizAnalyticsScope('teacher', user, body),
  };
}

/** True if the quiz matches the same filters as list analytics (`buildQuizMatch`). */
export async function isQuizAllowedForTeacherScope(
  quizId: string,
  scope: QuizAnalyticsScope
): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(quizId)) {
    return false;
  }
  const match = buildQuizMatch(scope);
  const count = await Quiz.countDocuments({
    _id: new mongoose.Types.ObjectId(quizId),
    ...match,
  });
  return count > 0;
}

function buildQuizMatch(scope: QuizAnalyticsScope): Record<string, unknown> {
  const match: Record<string, unknown> = {
    'scheduleSettings.isPublished': true,
  };

  if (scope.school) match['metaData.school'] = scope.school;
  if (scope.curriculum) match['metaData.curriculum'] = scope.curriculum;
  const subjectSlices = scope.gradeDivisionSubjectSlices;
  if (subjectSlices && subjectSlices.length > 0) {
    match.$or = subjectSlices.map(({ grade, division, subjects }) => ({
      'metaData.grade': grade,
      'metaData.division': division,
      'metaData.subject':
        subjects.length === 1 ? subjects[0] : { $in: subjects },
    }));
  } else if (scope.gradeDivisionPairs && scope.gradeDivisionPairs.length > 0) {
    match.$or = scope.gradeDivisionPairs.map(({ grade, division }) => ({
      'metaData.grade': grade,
      'metaData.division': division,
    }));
  } else {
    if (scope.grade) match['metaData.grade'] = scope.grade;
    if (scope.division.length > 0) {
      match['metaData.division'] = { $in: scope.division };
    }
  }
  if (scope.startDate) {
    match['scheduleSettings.startDate'] = {
      ...((match['scheduleSettings.startDate'] as Record<string, unknown>) ||
        {}),
      $gte: moment(scope.startDate).toDate(),
    };
  }
  if (scope.endDate) {
    const existing =
      (match['scheduleSettings.startDate'] as Record<string, unknown>) || {};
    match['scheduleSettings.startDate'] = {
      ...existing,
      $lte: moment(scope.endDate).endOf('day').toDate(),
    };
  }
  const subjectBoundToClassSlices = subjectSlices && subjectSlices.length > 0;
  if (scope.subjects.length > 0 && !subjectBoundToClassSlices) {
    match['metaData.subject'] =
      scope.subjects.length === 1 ? scope.subjects[0] : { $in: scope.subjects };
  }
  if (scope.quizIds.length > 0) {
    match['_id'] =
      scope.quizIds.length === 1
        ? new mongoose.Types.ObjectId(scope.quizIds[0])
        : { $in: scope.quizIds.map(id => new mongoose.Types.ObjectId(id)) };
  }
  if (scope.modes.length > 0) {
    match['mode'] =
      scope.modes.length === 1 ? scope.modes[0] : { $in: scope.modes };
  }
  if (scope.status.length > 0) {
    match['status'] =
      scope.status.length === 1 ? scope.status[0] : { $in: scope.status };
  }
  if (!scope.omitQuizCreatorFilter && scope.createdByEtherId) {
    match['userInfo.createdBy'] = scope.createdByEtherId;
  }
  if (scope.teacherEtherIds.length > 0) {
    match['userInfo.createdBy'] =
      scope.teacherEtherIds.length === 1
        ? scope.teacherEtherIds[0]
        : { $in: scope.teacherEtherIds };
  }
  return match;
}

/** Same quiz set as subject-performance / quiz-card (`Quiz.find` / `buildQuizMatch`). */
export async function countQuizzesForAnalyticsScope(
  scope: QuizAnalyticsScope,
  userAcademicYear?: {
    from: string;
    to: string;
  }
): Promise<number> {
  const match = buildQuizMatch(scope);
  logger.info(
    `[countQuizzesForAnalyticsScope] Quiz.countDocuments filter: ${util.inspect(
      match,
      {
        depth: null,
        maxArrayLength: null,
        breakLength: 120,
      }
    )}`
  );
  return Quiz.countDocuments({
    ...match,
    ...(userAcademicYear?.from && userAcademicYear?.to
      ? {
          'academicYear.from': userAcademicYear.from,
          'academicYear.to': userAcademicYear.to,
        }
      : {}),
  });
}

/** Sum of `StudentAttempt.timing.totalTimeSpent` for quizzes inside the analytics scope. */
export async function sumStudentAttemptTimeSecondsForAnalyticsScope(
  scope: QuizAnalyticsScope,
  userAcademicYear: {
    from: string;
    to: string;
    id: string;
  }
): Promise<number> {
  const quizMatch = buildQuizMatch(scope);
  const quizIds = await Quiz.find({
    ...quizMatch,
    ...(userAcademicYear?.from && userAcademicYear?.to
      ? {
          'academicYear.from': userAcademicYear.from,
          'academicYear.to': userAcademicYear.to,
        }
      : {}),
  }).distinct('_id');
  if (quizIds.length === 0) return 0;

  const result = await StudentAttempt.aggregate([
    { $match: { quizId: { $in: quizIds } } },
    {
      $group: {
        _id: null,
        totalTimeSpentSeconds: { $sum: '$timing.totalTimeSpent' },
      },
    },
  ]);
  return result[0]?.totalTimeSpentSeconds ?? 0;
}

export async function getTeacherQuizOverviewByScope(
  scope: QuizAnalyticsScope,
  options: { page: number; limit: number; searchKey?: string },
  userAcademicYear: {
    from: string;
    to: string;
    id: string;
  }
): Promise<{
  data: {
    quizId: string;
    title: string;
    classes: string;
    subject: string;
    mode: string;
    endDate: Date | null;
    averageScore: number;
    studentAttemptCount: number;
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
  totals: {
    averageScore: number;
    attemptedCount: number;
    assignedCount: number;
  };
}> {
  const quizMatch = buildQuizMatch(scope);
  if (options.searchKey?.trim()) {
    quizMatch['details.title'] = {
      $regex: options.searchKey.trim(),
      $options: 'i',
    };
  }

  logger.info(
    `[getTeacherQuizOverviewByScope] Final quiz match filter: ${util.inspect(
      quizMatch,
      {
        depth: null,
        maxArrayLength: null,
        breakLength: 120,
      }
    )}`
  );
  const skip = (options.page - 1) * options.limit;
  const [quizRows, totalCount, allMatchedQuizIds] = await Promise.all([
    /**As per the business logic, teacher should only see the quizzes of their academic year */
    Quiz.find({
      ...quizMatch,
      ...(userAcademicYear?.from && userAcademicYear?.to
        ? {
            'academicYear.from': userAcademicYear.from,
            'academicYear.to': userAcademicYear.to,
          }
        : {}),
    })
      .select(
        '_id details.title metaData.grade metaData.division metaData.subject mode scheduleSettings.endDate'
      )
      .sort({ 'scheduleSettings.endDate': 1, createdAt: -1 })
      .skip(skip)
      .limit(options.limit)
      .lean(),
    Quiz.countDocuments(quizMatch),
    Quiz.distinct('_id', quizMatch),
  ]);

  const overallAttemptMatch: Record<string, unknown> = {
    quizId: { $in: allMatchedQuizIds },
  };
  if (scope.studentEtherId?.trim()) {
    overallAttemptMatch['studentInfo.etherId'] = scope.studentEtherId.trim();
  }
  const [overallAverageScoreRows, overallAttemptedCount] = await Promise.all([
    StudentAttempt.aggregate([
      {
        $match: {
          ...overallAttemptMatch,
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: null,
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          _id: 0,
          averageScore: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: ['$totalPoints', '$maxPoints'] },
                      100,
                    ],
                  },
                  2,
                ],
              },
              0,
            ],
          },
        },
      },
    ]),
    getUniqueAttemptedQuizCount({
      quizIds: allMatchedQuizIds as (mongoose.Types.ObjectId | string)[],
      studentEtherId: scope.studentEtherId,
    }),
  ]);
  const totals = {
    averageScore: Number(overallAverageScoreRows[0]?.averageScore ?? 0),
    attemptedCount: Number(overallAttemptedCount ?? 0),
    assignedCount: totalCount,
  };

  if (quizRows.length === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
      totals,
    };
  }

  const quizIds = quizRows.map(q => q._id);
  const [avgRows, studentAttemptCountRows] = await Promise.all([
    StudentAttempt.aggregate([
      {
        $match: {
          quizId: { $in: quizIds },
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: '$quizId',
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          _id: 1,
          averageScore: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: ['$totalPoints', '$maxPoints'] },
                      100,
                    ],
                  },
                  2,
                ],
              },
              0,
            ],
          },
        },
      },
    ]),
    scope.studentEtherId?.trim()
      ? StudentAttempt.aggregate([
          {
            $match: {
              quizId: { $in: quizIds },
              'studentInfo.etherId': scope.studentEtherId.trim(),
              status: STUDENT_ATTEMPT_STATUS.COMPLETED,
            },
          },
          {
            $group: {
              _id: '$quizId',
            },
          },
          {
            $project: {
              _id: 1,
              attemptCount: { $literal: 1 },
            },
          },
        ])
      : Promise.resolve([]),
  ]);
  const avgByQuiz = new Map(
    avgRows.map(row => [String(row._id), Number(row.averageScore ?? 0)])
  );
  const studentAttemptCountByQuiz = new Map(
    studentAttemptCountRows.map(row => [
      String(row._id),
      Number(row.attemptCount ?? 0),
    ])
  );

  const data = quizRows.map(row => {
    const md = row.metaData as { grade?: string; division?: string | string[] };
    const grade = md?.grade ?? '';
    const division = Array.isArray(md?.division)
      ? md.division.join(',')
      : (md?.division ?? '');
    return {
      quizId: String(row._id),
      title: (row.details as { title?: string })?.title ?? '',
      classes: grade && division ? `Class ${grade}${division}` : '',
      subject: (row.metaData as { subject?: string })?.subject ?? '',
      mode: row.mode ?? '',
      endDate:
        (row.scheduleSettings as { endDate?: Date | null })?.endDate ?? null,
      averageScore: avgByQuiz.get(String(row._id)) ?? 0,
      studentAttemptCount: studentAttemptCountByQuiz.get(String(row._id)) ?? 0,
    };
  });
  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(totalCount / options.limit),
      totalCount,
      limit: options.limit,
    },
    totals,
  };
}
export async function getTeacherQuizOverviewByScopeWithoutPagination(
  scope: QuizAnalyticsScope
): Promise<{
  data: {
    quizId: string;
    title: string;
    classes: string;
    subject: string;
    mode: string;
    endDate: Date | null;
    averageScore: number;
    studentAttemptCount: number;
  }[];
}> {
  const quizMatch = buildQuizMatch(scope);

  const quizRows = await Quiz.find(quizMatch)
    .select(
      '_id details.title metaData.grade metaData.division metaData.subject mode scheduleSettings.endDate'
    )
    .sort({ 'scheduleSettings.endDate': 1, createdAt: -1 })
    .lean();

  if (quizRows.length === 0) {
    return { data: [] };
  }

  const quizIds = quizRows.map(q => q._id);
  const [avgRows, studentAttemptCountRows] = await Promise.all([
    StudentAttempt.aggregate([
      {
        $match: {
          quizId: { $in: quizIds },
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: '$quizId',
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          _id: 1,
          averageScore: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: ['$totalPoints', '$maxPoints'] },
                      100,
                    ],
                  },
                  2,
                ],
              },
              0,
            ],
          },
        },
      },
    ]),
    scope.studentEtherId?.trim()
      ? StudentAttempt.aggregate([
          {
            $match: {
              quizId: { $in: quizIds },
              'studentInfo.etherId': scope.studentEtherId.trim(),
              status: STUDENT_ATTEMPT_STATUS.COMPLETED,
            },
          },
          {
            $group: {
              _id: '$quizId',
            },
          },
          {
            $project: {
              _id: 1,
              attemptCount: { $literal: 1 },
            },
          },
        ])
      : Promise.resolve([]),
  ]);
  const avgByQuiz = new Map(
    avgRows.map(row => [String(row._id), Number(row.averageScore ?? 0)])
  );
  const studentAttemptCountByQuiz = new Map(
    studentAttemptCountRows.map(row => [
      String(row._id),
      Number(row.attemptCount ?? 0),
    ])
  );

  const data = quizRows.map(row => {
    const md = row.metaData as { grade?: string; division?: string | string[] };
    const grade = md?.grade ?? '';
    const division = Array.isArray(md?.division)
      ? md.division.join(',')
      : (md?.division ?? '');
    return {
      quizId: String(row._id),
      title: (row.details as { title?: string })?.title ?? '',
      classes: grade && division ? `Class ${grade}${division}` : '',
      subject: (row.metaData as { subject?: string })?.subject ?? '',
      mode: row.mode ?? '',
      endDate:
        (row.scheduleSettings as { endDate?: Date | null })?.endDate ?? null,
      averageScore: avgByQuiz.get(String(row._id)) ?? 0,
      studentAttemptCount: studentAttemptCountByQuiz.get(String(row._id)) ?? 0,
    };
  });

  return { data };
}

/** Student-side filters + date range for attempt-based APIs (high-risk, low-performing-classes). */
function buildAttemptMatchByStudentScope(
  scope: QuizAnalyticsScope
): Record<string, unknown> {
  const match: Record<string, unknown> = {
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  };
  if (scope.school) match['studentInfo.school'] = scope.school;
  if (scope.curriculum) match['studentInfo.curriculum'] = scope.curriculum;
  if (scope.grade) match['studentInfo.grade'] = scope.grade;
  if (scope.division.length > 0) {
    match['studentInfo.division'] =
      scope.division.length === 1 ? scope.division[0] : { $in: scope.division };
  }
  if (scope.startDate || scope.endDate) {
    const dateField = { $ifNull: ['$metadata.submittedAt', '$createdAt'] };
    const conditions: Record<string, unknown>[] = [];
    if (scope.startDate) {
      conditions.push({ $gte: [dateField, moment(scope.startDate).toDate()] });
    }
    if (scope.endDate) {
      conditions.push({
        $lte: [dateField, moment(scope.endDate).endOf('day').toDate()],
      });
    }
    match.$expr =
      conditions.length === 1 ? conditions[0] : { $and: conditions };
  }
  return match;
}

/** Optional quiz-side match after $lookup (for high-risk / low-performing). */
function buildQuizMatchAfterLookup(
  scope: QuizAnalyticsScope
): Record<string, unknown> {
  const match: Record<string, unknown> = {};
  const slices = scope.gradeDivisionSubjectSlices;
  if (slices && slices.length > 0) {
    match.$or = slices.map(({ grade, division, subjects }) => ({
      'quiz.metaData.grade': grade,
      'quiz.metaData.division': division,
      'quiz.metaData.subject':
        subjects.length === 1 ? subjects[0] : { $in: subjects },
    }));
  } else if (scope.subjects.length > 0) {
    match['quiz.metaData.subject'] =
      scope.subjects.length === 1 ? scope.subjects[0] : { $in: scope.subjects };
  }
  if (scope.modes.length > 0) {
    match['quiz.mode'] =
      scope.modes.length === 1 ? scope.modes[0] : { $in: scope.modes };
  }
  if (scope.status.length > 0) {
    match['quiz.status'] =
      scope.status.length === 1 ? scope.status[0] : { $in: scope.status };
  }
  if (scope.quizIds.length > 0) {
    const ids = scope.quizIds.map(id => new mongoose.Types.ObjectId(id));
    match['quiz._id'] = ids.length === 1 ? ids[0] : { $in: ids };
  }
  return match;
}

export async function getQuizCardMetrics(
  scope: QuizAnalyticsScope,
  enrolledCount: number
): Promise<{
  quizzesCreated: number;
  enrolledCount: number;
  totalParticipants: number;
  participationRate: number;
  completionRate: number;
  avgStudentScore: number;
  lowestStudentAverage: number;
  highestStudentAverage: number;
  totalTimeSpentSeconds: number;
}> {
  const quizMatch = buildQuizMatch(scope);
  const quizIdsResult = await Quiz.find(quizMatch).select('_id').lean();
  const quizIds = quizIdsResult.map(q => q._id);
  if (quizIds.length === 0) {
    return {
      quizzesCreated: 0,
      enrolledCount,
      totalParticipants: 0,
      participationRate: 0,
      completionRate: 0,
      avgStudentScore: 0,
      lowestStudentAverage: 0,
      highestStudentAverage: 0,
      totalTimeSpentSeconds: 0,
    };
  }

  const [
    participantsResult,
    completersResult,
    avgResult,
    studentAverageRange,
    totalTimeSpentResult,
  ] = await Promise.all([
    StudentAttempt.aggregate([
      { $match: { quizId: { $in: quizIds } } },
      { $group: { _id: '$studentInfo.etherId' } },
      { $count: 'count' },
    ]),
    StudentAttempt.aggregate([
      {
        $match: {
          quizId: { $in: quizIds },
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        },
      },
      { $group: { _id: '$studentInfo.etherId' } },
      { $count: 'count' },
    ]),
    StudentAttempt.aggregate([
      {
        $match: {
          quizId: { $in: quizIds },
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: null,
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          avg: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
              0,
            ],
          },
        },
      },
    ]),
    StudentAttempt.aggregate([
      {
        $match: {
          quizId: { $in: quizIds },
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        },
      },
      {
        $group: {
          _id: '$studentInfo.etherId',
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          avgScore: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
              0,
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          lowestStudentAverage: { $min: '$avgScore' },
          highestStudentAverage: { $max: '$avgScore' },
        },
      },
    ]),
    StudentAttempt.aggregate([
      { $match: { quizId: { $in: quizIds } } },
      {
        $group: {
          _id: null,
          totalTimeSpentSeconds: { $sum: '$timing.totalTimeSpent' },
        },
      },
    ]),
  ]);

  const participants = participantsResult[0]?.count ?? 0;
  const completers = completersResult[0]?.count ?? 0;
  const avgStudentScore = avgResult[0]?.avg ?? 0;
  const lowestStudentAverageRaw =
    studentAverageRange[0]?.lowestStudentAverage ?? 0;
  const highestStudentAverageRaw =
    studentAverageRange[0]?.highestStudentAverage ?? 0;
  const totalTimeSpentSeconds =
    totalTimeSpentResult[0]?.totalTimeSpentSeconds ?? 0;

  const participationRate =
    enrolledCount > 0
      ? Math.round((participants / enrolledCount) * 100 * 100) / 100
      : 0;
  const completionRate =
    participants > 0
      ? Math.round((completers / participants) * 100 * 100) / 100
      : 0;

  return {
    quizzesCreated: quizIds.length,
    enrolledCount,
    totalParticipants: participants,
    participationRate,
    completionRate,
    avgStudentScore: Math.round(avgStudentScore * 100) / 100,
    lowestStudentAverage: Math.round(lowestStudentAverageRaw * 100) / 100,
    highestStudentAverage: Math.round(highestStudentAverageRaw * 100) / 100,
    totalTimeSpentSeconds: Math.round(totalTimeSpentSeconds),
  };
}

export async function getTopPerformersOrStruggling(
  scope: QuizAnalyticsScope,
  options: {
    sortOrder: 'asc' | 'desc';
    page: number;
    limit: number;
    sortField: string;
  }
): Promise<{
  data: {
    etherId: string;
    name: string;
    grade: string;
    division: string;
    quizzesCompleted: number;
    avgScore: number;
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
}> {
  const quizMatch = buildQuizMatch(scope);
  const quizIdsResult = await Quiz.find(quizMatch).select('_id').lean();
  const quizIds = quizIdsResult.map(q => q._id);
  if (quizIds.length === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
    };
  }

  const sortDir = options.sortOrder === 'asc' ? 1 : -1;
  const sortField =
    options.sortField === 'avgScore'
      ? 'avgScore'
      : options.sortField === 'quizzesCompleted'
        ? 'quizzesCompleted'
        : 'avgScore';

  const groupedAttemptsPipeline = [
    {
      $match: {
        quizId: { $in: quizIds },
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
      },
    },
    {
      $group: {
        _id: '$studentInfo.etherId',
        name: { $first: '$studentInfo.name' },
        grade: { $first: '$studentInfo.grade' },
        division: { $first: '$studentInfo.division' },
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
        quizzesCompleted: { $sum: 1 },
      },
    },
    {
      $addFields: {
        avgScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100],
                },
                2,
              ],
            },
            0,
          ],
        },
      },
    },
  ];
  // console.log("groupedAttemptsPipeline",JSON.stringify( groupedAttemptsPipeline,null,2))
  const countResult = await StudentAttempt.aggregate([
    ...groupedAttemptsPipeline,
    { $count: 'totalCount' },
  ]);

  const overallTotalCount = countResult[0]?.totalCount ?? 0;
  if (overallTotalCount === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
    };
  }

  // Restrict list using deterministic cohort rules:
  // - n = 1  => neutral only (show none)
  // - n = 2/3 => show exactly 1 (top for desc, struggling for asc)
  // - n >= 4 => show floor(25% of n), minimum 1
  let cohortCount = 0;
  if (overallTotalCount < 4) {
    cohortCount = overallTotalCount === 1 ? 0 : 1;
  } else {
    cohortCount = Math.max(1, Math.floor(overallTotalCount * 0.25));
  }

  console.log('cohortCount', cohortCount, overallTotalCount);
  if (cohortCount === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
    };
  }
  const cohortOffset = (options.page - 1) * options.limit;
  if (cohortOffset >= cohortCount) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: Math.ceil(cohortCount / options.limit),
        totalCount: cohortCount,
        limit: options.limit,
      },
    };
  }

  const effectiveLimit = Math.min(options.limit, cohortCount - cohortOffset);

  const result = await StudentAttempt.aggregate([
    ...groupedAttemptsPipeline,
    { $sort: { [sortField]: sortDir, name: 1 } },
    { $skip: cohortOffset },
    { $limit: effectiveLimit },
    {
      $project: {
        _id: 0,
        etherId: '$_id',
        name: 1,
        grade: 1,
        division: 1,
        quizzesCompleted: 1,
        avgScore: 1,
      },
    },
  ]);

  const data = result ?? [];

  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(cohortCount / options.limit),
      totalCount: cohortCount,
      limit: options.limit,
    },
  };
}

export async function getQuestionAccuracy(
  scope: QuizAnalyticsScope,
  options: {
    page: number;
    limit: number;
    sortField: string;
    sortOrder: 'asc' | 'desc';
    type: 'excelled' | 'struggled';
  }
): Promise<{
  data: {
    quizId: string;
    questionId: string;
    questionText: string;
    difficultyLevel: string;
    attemptedCount: number;
    correctCount: number;
    incorrectCount: number;
    correctRate: number;
    incorrectRate: number;
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
}> {
  const sortDir = options.sortOrder === 'asc' ? 1 : -1;
  const sortField = options.sortField || 'correctRate';

  const basePipeline: mongoose.PipelineStage[] = [
    {
      $match: {
        quizId: {
          $in: scope.quizIds.map(id => new mongoose.Types.ObjectId(id)),
        },
      },
    },
    { $unwind: '$responses' },
    {
      $group: {
        _id: { quizId: '$quizId', questionId: '$responses.questionId' },
        correctCount: { $sum: { $cond: ['$responses.isCorrect', 1, 0] } },
        incorrectCount: { $sum: { $cond: ['$responses.isCorrect', 0, 1] } },
        attemptedCount: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: 'questions',
        localField: '_id.questionId',
        foreignField: '_id',
        as: 'q',
      },
    },
    { $unwind: { path: '$q', preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        correctRate: {
          $cond: [
            { $gt: ['$attemptedCount', 0] },
            {
              $round: [
                {
                  $multiply: [
                    { $divide: ['$correctCount', '$attemptedCount'] },
                    100,
                  ],
                },
                2,
              ],
            },
            0,
          ],
        },
        incorrectRate: {
          $cond: [
            { $gt: ['$attemptedCount', 0] },
            {
              $round: [
                {
                  $multiply: [
                    { $divide: ['$incorrectCount', '$attemptedCount'] },
                    100,
                  ],
                },
                2,
              ],
            },
            0,
          ],
        },
        questionText: {
          $ifNull: [
            '$q.questionObject.question',
            {
              $ifNull: [
                '$q.questionObject.title',
                { $ifNull: ['$q.questionObject.instructions', ''] },
              ],
            },
          ],
        },
        difficultyLevel: { $ifNull: ['$q.difficultyLevel', ''] },
      },
    },
    // ✅ Filter AFTER correctRate is calculated
    {
      $match:
        options.type === 'excelled'
          ? { correctRate: { $gte: 50 } }
          : { correctRate: { $lt: 50 } },
    },
    // ✅ Sort is now active
    // { $sort: { [sortField]: sortDir } },
  ];
  console.log('basePipeline', JSON.stringify(basePipeline, null, 2));
  const countResult = await StudentAttempt.aggregate([
    ...basePipeline,
    { $count: 'totalCount' },
  ]);
  const overallTotalCount = countResult[0]?.totalCount ?? 0;
  if (overallTotalCount === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
    };
  }

  // Apply the same cohort rule used for top performers / top struggling.
  const cohortCount = overallTotalCount;
  if (cohortCount === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
    };
  }

  const cohortOffset = (options.page - 1) * options.limit;
  if (cohortOffset >= cohortCount) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: Math.ceil(cohortCount / options.limit),
        totalCount: cohortCount,
        limit: options.limit,
      },
    };
  }

  const effectiveLimit = Math.min(options.limit, cohortCount - cohortOffset);

  const data = await StudentAttempt.aggregate([
    ...basePipeline,
    // { $sort: { [sortField]: sortDir } },
    { $skip: cohortOffset },
    { $limit: effectiveLimit },
    {
      $project: {
        _id: 0,
        quizId: { $toString: '$_id.quizId' },
        questionId: { $toString: '$_id.questionId' },
        questionText: 1,
        difficultyLevel: 1,
        attemptedCount: 1,
        correctCount: 1,
        incorrectCount: 1,
        correctRate: 1,
        incorrectRate: 1,
      },
    },
  ]);

  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(cohortCount / options.limit),
      totalCount: cohortCount,
      limit: options.limit,
    },
  };
}

export async function getSubjectPerformance(
  scope: QuizAnalyticsScope,
  studentEtherIds: string[],
  options: { sortField: string; sortOrder: 'asc' | 'desc' },
  academicYear?: {
    from: string;
    to: string;
  }
): Promise<
  {
    subject: string;
    quizzesCreated: number;
    completedQuizzes: number;
    avgScore: number;
    highest: number;
    lowest: number;
  }[]
> {
  const quizMatch = buildQuizMatch(scope);
  logger.info(
    `[getSubjectPerformance] Quiz.find filter: ${util.inspect(quizMatch, {
      depth: null,
      maxArrayLength: null,
      breakLength: 120,
    })}`
  );
  const quizList = await Quiz.find({
    ...quizMatch,
    ...(academicYear?.from && academicYear?.to
      ? {
          'academicYear.from': academicYear.from,
          'academicYear.to': academicYear.to,
        }
      : {}),
  })
    .select('_id metaData.subject')
    .lean();
  if (quizList.length === 0) return [];

  const quizIds = quizList.map(q => q._id);
  const subjectCounts: Record<string, number> = {};
  quizList.forEach(q => {
    const sub = (q.metaData as { subject?: string })?.subject ?? '';
    subjectCounts[sub] = (subjectCounts[sub] ?? 0) + 1;
  });

  const scoreBySubject = await StudentAttempt.aggregate([
    {
      $match: {
        quizId: { $in: quizIds },
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
        ...(studentEtherIds.length > 0
          ? {
              'studentInfo.etherId':
                studentEtherIds.length === 1
                  ? studentEtherIds[0]
                  : { $in: studentEtherIds },
            }
          : {}),
      },
    },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    {
      $addFields: {
        attemptScorePct: {
          $cond: [
            { $gt: ['$scoring.maxPoints', 0] },
            {
              $multiply: [
                { $divide: ['$scoring.totalPoints', '$scoring.maxPoints'] },
                100,
              ],
            },
            0,
          ],
        },
      },
    },
    {
      $group: {
        _id: '$quiz.metaData.subject',
        completedQuizIds: { $addToSet: '$quizId' },
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
        highest: { $max: '$attemptScorePct' },
        lowest: { $min: '$attemptScorePct' },
      },
    },
    {
      $project: {
        subject: '$_id',
        completedQuizzes: { $size: '$completedQuizIds' },
        avgScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100],
                },
                2,
              ],
            },
            0,
          ],
        },
        highest: { $round: ['$highest', 2] },
        lowest: { $round: ['$lowest', 2] },
      },
    },
  ]);

  const sortDir = options.sortOrder === 'asc' ? 1 : -1;
  const list = Object.entries(subjectCounts).map(
    ([subject, quizzesCreated]) => {
      const row = scoreBySubject.find(s => s.subject === subject);
      return {
        subject,
        quizzesCreated,
        completedQuizzes: row?.completedQuizzes ?? 0,
        avgScore: row?.avgScore ?? 0,
        highest: row?.highest ?? 0,
        lowest: row?.lowest ?? 0,
      };
    }
  );
  list.sort((a, b) => {
    const aVal = (a as Record<string, unknown>)[options.sortField];
    const bVal = (b as Record<string, unknown>)[options.sortField];
    if (aVal === bVal) return 0;
    return (aVal as number) < (bVal as number) ? -sortDir : sortDir;
  });
  return list;
}

export function emptyScoreDistributionForStep(
  step: number
): { range: string; count: number }[] {
  const bins: { range: string; low: number; high: number }[] = [];
  for (let low = 0; low < 100; low += step) {
    const high = Math.min(low + step, 100);
    bins.push({ range: `${low}-${high}`, low, high });
  }
  return bins.map(b => ({ range: b.range, count: 0 }));
}

export async function getScoreDistribution(
  quizId: string,
  step: number
): Promise<{ range: string; count: number }[]> {
  const bins: { range: string; low: number; high: number }[] = [];
  for (let low = 0; low < 100; low += step) {
    const high = Math.min(low + step, 100);
    bins.push({ range: `${low}-${high}`, low, high });
  }
  if (bins.length === 0) return [];

  const quiz = await Quiz.findById(quizId).lean();
  if (!quiz) return bins.map(b => ({ range: b.range, count: 0 }));

  const completed = await StudentAttempt.find({
    quizId: new mongoose.Types.ObjectId(quizId),
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  })
    .select('scoring.totalPoints scoring.maxPoints')
    .lean();

  const counts: number[] = new Array(bins.length).fill(0);
  for (const a of completed) {
    const max = a.scoring?.maxPoints ?? 0;
    const total = a.scoring?.totalPoints ?? 0;
    const pct = max > 0 ? (total / max) * 100 : 0;
    for (let i = 0; i < bins.length; i++) {
      const { low, high } = bins[i];
      if (pct >= low && (high >= 100 ? pct <= high : pct < high)) {
        counts[i]++;
        break;
      }
    }
  }

  return bins.map((b, i) => ({ range: b.range, count: counts[i] ?? 0 }));
}

export async function getTimeComparison(
  scope: QuizAnalyticsScope,
  options: {
    page: number;
    limit: number;
    sortField: string;
    sortOrder: 'asc' | 'desc';
  }
): Promise<{
  data: {
    quizId: string;
    quizTitle: string;
    allowedTimeSeconds: number;
    avgCompletionTimeSeconds: number;
    percentOfAllowed: number;
    completedAttemptsCount: number;
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
}> {
  const quizMatch = buildQuizMatch(scope);
  const quizList = await Quiz.find(quizMatch)
    .select('_id details.title details.duration')
    .lean();
  if (quizList.length === 0) {
    return {
      data: [],
      pagination: {
        currentPage: options.page,
        totalPages: 0,
        totalCount: 0,
        limit: options.limit,
      },
    };
  }

  const quizIds = quizList.map(q => q._id);
  const timeAgg = await StudentAttempt.aggregate([
    {
      $match: {
        quizId: { $in: quizIds },
        status: STUDENT_ATTEMPT_STATUS.COMPLETED,
      },
    },
    {
      $group: {
        _id: '$quizId',
        avgTime: { $avg: '$timing.totalTimeSpent' },
        count: { $sum: 1 },
      },
    },
  ]);

  const sortDir = options.sortOrder === 'asc' ? 1 : -1;
  const rows = quizList.map(q => {
    const agg = timeAgg.find(
      (a: { _id: mongoose.Types.ObjectId }) =>
        a._id.toString() === q._id.toString()
    );
    // Quiz duration is stored in minutes; attempts timing is stored in seconds.
    const allowedMinutes = (q.details as { duration?: number })?.duration ?? 0;
    const allowed = allowedMinutes > 0 ? allowedMinutes * 60 : 0;
    const avgTime = agg?.avgTime ?? 0;
    const percentOfAllowed =
      allowed > 0 ? Math.round((avgTime / allowed) * 100 * 100) / 100 : 0;
    return {
      quizId: (q._id as mongoose.Types.ObjectId).toString(),
      quizTitle: (q.details as { title?: string })?.title ?? '',
      allowedTimeSeconds: allowed,
      avgCompletionTimeSeconds: Math.round(avgTime * 100) / 100,
      percentOfAllowed,
      completedAttemptsCount: agg?.count ?? 0,
    };
  });

  rows.sort((a, b) => {
    const aVal = (a as Record<string, unknown>)[options.sortField];
    const bVal = (b as Record<string, unknown>)[options.sortField];
    if (aVal === bVal) return 0;
    return (aVal as number) < (bVal as number) ? -sortDir : sortDir;
  });

  const totalCount = rows.length;
  const start = (options.page - 1) * options.limit;
  const data = rows.slice(start, start + options.limit);

  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(totalCount / options.limit),
      totalCount,
      limit: options.limit,
    },
  };
}

export async function getScoreTrend(
  studentEtherId: string,
  scope: {
    startDate?: string;
    endDate?: string;
    subjects: string[];
    modes: string[];
  }
): Promise<
  {
    month: string;
    totalQuizzes: number;
    totalScoreAvg: number;
    quizzes: { quizId: string; quizTitle: string; score: number }[];
  }[]
> {
  const match: Record<string, unknown> = {
    'studentInfo.etherId': studentEtherId,
    status: STUDENT_ATTEMPT_STATUS.COMPLETED,
  };
  if (scope.startDate) {
    (match as Record<string, unknown>)['metadata.submittedAt'] = {
      $gte: moment(scope.startDate).toDate(),
    };
  }
  if (scope.endDate) {
    const m = (match['metadata.submittedAt'] as Record<string, unknown>) || {};
    match['metadata.submittedAt'] = {
      ...m,
      $lte: moment(scope.endDate).endOf('day').toDate(),
    };
  }

  const attempts = await StudentAttempt.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: '$quiz' },
    ...(scope.subjects.length > 0
      ? [{ $match: { 'quiz.metaData.subject': { $in: scope.subjects } } }]
      : []),
    ...(scope.modes.length > 0
      ? [{ $match: { 'quiz.mode': { $in: scope.modes } } }]
      : []),
    {
      $addFields: {
        month: {
          $dateToString: {
            format: '%Y-%m',
            date: { $ifNull: ['$metadata.submittedAt', '$createdAt'] },
          },
        },
        score: {
          $cond: [
            { $gt: ['$scoring.maxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [
                    { $divide: ['$scoring.totalPoints', '$scoring.maxPoints'] },
                    100,
                  ],
                },
                2,
              ],
            },
            0,
          ],
        },
        quizTitle: '$quiz.details.title',
      },
    },
    {
      $group: {
        _id: '$month',
        quizzes: {
          $push: {
            quizId: { $toString: '$quizId' },
            quizTitle: '$quizTitle',
            score: '$score',
          },
        },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        month: '$_id',
        totalQuizzes: { $size: '$quizzes' },
        quizzes: 1,
        _id: 0,
      },
    },
  ]);

  return attempts.map(
    (row: {
      month: string;
      totalQuizzes: number;
      quizzes: { quizId: string; quizTitle: string; score: number }[];
    }) => {
      const totalScore = row.quizzes.reduce((sum, quiz) => sum + quiz.score, 0);
      const totalScoreAvg =
        row.totalQuizzes > 0
          ? Math.round((totalScore / row.totalQuizzes) * 100) / 100
          : 0;

      return {
        ...row,
        totalScoreAvg,
      };
    }
  );
}

export async function getStudentAttemptRate(
  studentEtherId: string,
  studentScope: {
    school: string;
    curriculum: string;
    grade: string;
    division: string;
  },
  scope: {
    startDate?: string;
    endDate?: string;
    subjects: string[];
    modes: string[];
  }
): Promise<{
  totalNoOfQuiz: number;
  attemptsStarted: number;
  attemptsCompleted: number;
  attemptRate: number;
  completionRate: number;
  avgStudentScore: number;
  totalCompleteExpiredCount: number;
}> {
  const quizFilters: Record<string, unknown> = {
    'metaData.school': studentScope.school,
    'metaData.curriculum': studentScope.curriculum,
    'metaData.grade': studentScope.grade,
    'metaData.division': studentScope.division,
    'scheduleSettings.isPublished': true,
    status: QUIZ_STATUS.APPROVED as string,
  };
  if (scope.subjects.length > 0)
    quizFilters['metaData.subject'] = { $in: scope.subjects };
  if (scope.modes.length > 0) quizFilters['mode'] = { $in: scope.modes };

  // Filter quizzes by their scheduled startDate (not createdAt / not by attempt submittedAt).
  // If a date range is provided, include quizzes whose `scheduleSettings.startDate`
  // falls inside the selected range (inclusive).
  if (scope.startDate || scope.endDate) {
    const start = scope.startDate
      ? moment(scope.startDate).toDate()
      : undefined;
    const end = scope.endDate
      ? moment(scope.endDate).endOf('day').toDate()
      : undefined;
    if (end) {
      quizFilters['scheduleSettings.startDate'] = {
        ...(quizFilters['scheduleSettings.startDate'] as object),
        $lte: end,
      };
    }
    if (start) {
      quizFilters['scheduleSettings.startDate'] = {
        ...(quizFilters['scheduleSettings.startDate'] as object),
        $gte: start,
      };
    }
  }

  const eligibleQuizIds = await Quiz.find(quizFilters).select('_id').lean();
  const quizIds = eligibleQuizIds.map(q => q._id);
  const totalNoOfQuiz = quizIds.length;

  if (totalNoOfQuiz === 0) {
    return {
      totalNoOfQuiz: 0,
      attemptsStarted: 0,
      attemptsCompleted: 0,
      attemptRate: 0,
      completionRate: 0,
      avgStudentScore: 0,
      totalCompleteExpiredCount: 0,
    };
  }

  const attemptMatch: Record<string, unknown> = {
    'studentInfo.etherId': studentEtherId,
    quizId: { $in: quizIds },
  };

  const [startedAgg, completedAgg] = await Promise.all([
    StudentAttempt.aggregate([
      { $match: attemptMatch },
      { $group: { _id: '$quizId' } },
      { $count: 'count' },
    ]),
    StudentAttempt.aggregate([
      { $match: { ...attemptMatch, status: STUDENT_ATTEMPT_STATUS.COMPLETED } },
      {
        $group: {
          _id: '$quizId',
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $group: {
          _id: null,
          attemptsCompleted: { $sum: 1 },
          totalPoints: { $sum: '$totalPoints' },
          maxPoints: { $sum: '$maxPoints' },
        },
      },
      {
        $project: {
          _id: 0,
          attemptsCompleted: 1,
          avgStudentScore: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
              0,
            ],
          },
        },
      },
    ]),
  ]);

  const [completedQuizIds, expiredQuizDocs] = await Promise.all([
    StudentAttempt.distinct('quizId', {
      'studentInfo.etherId': studentEtherId,
      status: STUDENT_ATTEMPT_STATUS.COMPLETED,
      quizId: { $in: quizIds },
    }),
    Quiz.find({
      _id: { $in: quizIds },
      'scheduleSettings.endDate': { $lt: moment().toDate() },
    })
      .select('_id')
      .lean(),
  ]);

  const totalCompleteExpiredCount = new Set([
    ...completedQuizIds.map(id => id.toString()),
    ...expiredQuizDocs.map(q => q._id.toString()),
  ]).size;

  const attemptsStarted = startedAgg[0]?.count ?? 0;
  const attemptsCompleted = completedAgg[0]?.attemptsCompleted ?? 0;
  const avgStudentScoreRaw = completedAgg[0]?.avgStudentScore ?? 0;
  const attemptRate =
    totalNoOfQuiz > 0
      ? Math.round((attemptsStarted / totalNoOfQuiz) * 100 * 100) / 100
      : 0;
  const completionRate =
    attemptsStarted > 0
      ? Math.round((attemptsCompleted / attemptsStarted) * 100 * 100) / 100
      : 0;

  return {
    totalNoOfQuiz,
    attemptsStarted,
    attemptsCompleted,
    attemptRate,
    completionRate,
    avgStudentScore: Math.round(avgStudentScoreRaw * 100) / 100,
    totalCompleteExpiredCount,
  };
}

export async function getAdminDashboardSummary(
  scope: QuizAnalyticsScope
): Promise<{
  overallAverageScore: number;
  quizzesPendingApproval: number;
  quizzesApproved: number;
  quizzesRejected: number;
}> {
  const baseMatch: Record<string, unknown> = {
    'scheduleSettings.isPublished': true,
  };
  if (scope.school) baseMatch['metaData.school'] = scope.school;
  if (scope.curriculum) baseMatch['metaData.curriculum'] = scope.curriculum;
  if (scope.grade) baseMatch['metaData.grade'] = scope.grade;
  if (scope.division.length > 0)
    baseMatch['metaData.division'] = { $in: scope.division };
  if (scope.subjects.length > 0) {
    baseMatch['metaData.subject'] =
      scope.subjects.length === 1 ? scope.subjects[0] : { $in: scope.subjects };
  }
  if (scope.modes.length > 0) {
    baseMatch['mode'] =
      scope.modes.length === 1 ? scope.modes[0] : { $in: scope.modes };
  }
  if (scope.startDate) {
    baseMatch['createdAt'] = { $gte: moment(scope.startDate).toDate() };
  }
  if (scope.endDate) {
    const existing = (baseMatch['createdAt'] as Record<string, unknown>) || {};
    baseMatch['createdAt'] = {
      ...existing,
      $lte: moment(scope.endDate).endOf('day').toDate(),
    };
  }
  if (scope.teacherEtherIds.length > 0) {
    baseMatch['userInfo.createdBy'] =
      scope.teacherEtherIds.length === 1
        ? scope.teacherEtherIds[0]
        : { $in: scope.teacherEtherIds };
  }

  const quizIdsForAvg = await Quiz.find(baseMatch)
    .select('_id')
    .lean()
    .then(q => q.map(x => x._id));
  const quizMatchForAvg =
    quizIdsForAvg.length > 0
      ? { quizId: { $in: quizIdsForAvg } }
      : { quizId: { $in: [] } };

  const [statusCounts, avgResult] = await Promise.all([
    Quiz.aggregate([
      { $match: baseMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    StudentAttempt.aggregate([
      {
        $match: {
          status: STUDENT_ATTEMPT_STATUS.COMPLETED,
          ...quizMatchForAvg,
        },
      },
      {
        $group: {
          _id: null,
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          avg: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              { $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100] },
              0,
            ],
          },
        },
      },
    ]),
  ]);

  const pending =
    statusCounts.find((s: { _id: string }) => s._id === QUIZ_STATUS.PENDING)
      ?.count ?? 0;
  const approved =
    statusCounts.find((s: { _id: string }) => s._id === QUIZ_STATUS.APPROVED)
      ?.count ?? 0;
  const rejected =
    statusCounts.find((s: { _id: string }) => s._id === QUIZ_STATUS.REJECTED)
      ?.count ?? 0;
  const overallAverageScore = avgResult[0]?.avg ?? 0;

  return {
    overallAverageScore: Math.round(overallAverageScore * 100) / 100,
    quizzesPendingApproval: pending,
    quizzesApproved: approved,
    quizzesRejected: rejected,
  };
}

export async function getQuizStatusMetrics(
  school: string,
  academicYear?: { from?: string; to?: string; id?: string }
) {
  const baseMatch: Record<string, unknown> = {
    'scheduleSettings.isPublished': true,
    'metaData.school': school,
    mode: { $nin: [QUIZ_MODE.PRACTICE_MODE] },
  };

  if (academicYear?.from) {
    baseMatch['academicYear.from'] = academicYear.from;
  }
  if (academicYear?.to) {
    baseMatch['academicYear.to'] = academicYear.to;
  }

  const statusCounts = await Quiz.aggregate([
    { $match: baseMatch },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  console.log('statusCounts', [
    { $match: baseMatch },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const pending =
    statusCounts.find((s: { _id: string }) => s._id === QUIZ_STATUS.PENDING)
      ?.count ?? 0;
  const approved =
    statusCounts.find((s: { _id: string }) => s._id === QUIZ_STATUS.APPROVED)
      ?.count ?? 0;
  const rejected =
    statusCounts.find((s: { _id: string }) => s._id === QUIZ_STATUS.REJECTED)
      ?.count ?? 0;

  const totalQuizzes = pending + approved + rejected;

  return {
    totalQuizzes,
    quizzesPendingApproval: pending,
    quizzesApproved: approved,
    quizzesRejected: rejected,
  };
}

export async function getAdminClassPerformanceOverview(
  school: string,
  academicYear: { from?: string; to?: string; id?: string } | undefined,
  options: {
    page: number;
    limit: number;
    sortField: string;
    sortOrder: 'asc' | 'desc';
  },
  filters?: {
    startDate?: string;
    endDate?: string;
    performance?: Array<'Needs Attention' | 'Average' | 'Good'>;
    grades?: string[];
    searchKey?: string;
  }
): Promise<{
  data: {
    className: string;
    totalQuiz: number;
    classAverage: number;
    classPerformance: 'Needs Attention' | 'Average' | 'Good';
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
}> {
  const quizMatch: Record<string, unknown> = {
    'scheduleSettings.isPublished': true,
    'metaData.school': school,
  };

  const hasExplicitDateFilters = Boolean(
    filters?.startDate || filters?.endDate
  );
  const effectiveStartDate = filters?.startDate ?? academicYear?.from;
  const effectiveEndDate = filters?.endDate ?? academicYear?.to;

  if (hasExplicitDateFilters) {
    const startDateRange: Record<string, Date> = {};
    if (filters?.startDate) {
      startDateRange.$gte = moment(filters.startDate).toDate();
    }
    if (filters?.endDate) {
      startDateRange.$lte = moment(filters.endDate).endOf('day').toDate();
    }
    quizMatch['scheduleSettings.startDate'] = startDateRange;
  } else {
    if (academicYear?.from || academicYear?.to) {
      const startDateRange: Record<string, Date> = {};
      if (academicYear?.from) {
        startDateRange.$gte = moment(academicYear.from).toDate();
      }
      if (academicYear?.to) {
        startDateRange.$lte = moment(academicYear.to).endOf('day').toDate();
      }
      quizMatch['scheduleSettings.startDate'] = startDateRange;
    }
  }
  const [quizCountsByClass, avgByClass] = await Promise.all([
    Quiz.aggregate([
      { $match: quizMatch },
      {
        $group: {
          _id: {
            grade: '$metaData.grade',
            division: '$metaData.division',
          },
          totalQuiz: { $sum: 1 },
        },
      },
    ]),
    StudentAttempt.aggregate([
      { $match: { status: STUDENT_ATTEMPT_STATUS.COMPLETED } },
      {
        $lookup: {
          from: 'quizzes',
          localField: 'quizId',
          foreignField: '_id',
          as: 'quiz',
        },
      },
      { $unwind: { path: '$quiz', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          'quiz.scheduleSettings.isPublished': true,
          'quiz.metaData.school': school,
          ...(effectiveStartDate || effectiveEndDate
            ? {
                'quiz.scheduleSettings.startDate': {
                  ...(effectiveStartDate
                    ? { $gte: moment(effectiveStartDate).toDate() }
                    : {}),
                  ...(effectiveEndDate
                    ? {
                        $lte: moment(effectiveEndDate).endOf('day').toDate(),
                      }
                    : {}),
                },
              }
            : {}),
        },
      },
      {
        $group: {
          _id: {
            grade: '$quiz.metaData.grade',
            division: '$quiz.metaData.division',
          },
          totalPoints: { $sum: '$scoring.totalPoints' },
          maxPoints: { $sum: '$scoring.maxPoints' },
        },
      },
      {
        $project: {
          _id: 1,
          classAverage: {
            $cond: [
              { $gt: ['$maxPoints', 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: ['$totalPoints', '$maxPoints'] },
                      100,
                    ],
                  },
                  2,
                ],
              },
              0,
            ],
          },
        },
      },
    ]),
  ]);

  const normalizeDivision = (division: unknown): string => {
    if (typeof division === 'string') {
      return division.trim();
    }
    if (Array.isArray(division)) {
      const first = division.find(d => typeof d === 'string' && d.trim());
      return typeof first === 'string' ? first.trim() : '';
    }
    return '';
  };

  const avgMap = new Map<string, number>();
  for (const row of avgByClass) {
    const grade = (row?._id?.grade ?? '').toString().trim();
    const division = normalizeDivision(row?._id?.division);
    if (!grade || !division) continue;
    const key = `${grade}|${division}`;
    avgMap.set(key, row.classAverage ?? 0);
  }

  const distinctClassesMap = new Map<
    string,
    { className: string; grade: string; totalQuiz: number }
  >();
  for (const row of quizCountsByClass) {
    const grade = (row?._id?.grade ?? '').toString().trim();
    const division = normalizeDivision(row?._id?.division);
    if (!grade || !division) continue;
    const key = `${grade}|${division}`;
    const existing = distinctClassesMap.get(key);
    if (existing) {
      existing.totalQuiz += row.totalQuiz ?? 0;
      continue;
    }
    distinctClassesMap.set(key, {
      className: `Class ${grade} ${division}`.trim(),
      grade,
      totalQuiz: row.totalQuiz ?? 0,
    });
  }

  const rows = Array.from(distinctClassesMap.entries()).map(([key, row]) => {
    const classAverage = avgMap.get(key) ?? 0;
    const classPerformance: 'Needs Attention' | 'Average' | 'Good' =
      classAverage < 40
        ? 'Needs Attention'
        : classAverage > 70
          ? 'Good'
          : 'Average';
    return {
      className: row.className,
      grade: row.grade,
      totalQuiz: row.totalQuiz,
      classAverage,
      classPerformance,
    };
  });

  const gradeSet = new Set(
    (filters?.grades ?? []).map(g => g.trim()).filter(Boolean)
  );
  const performanceSet = new Set(filters?.performance ?? []);
  const searchKey = (filters?.searchKey ?? '').trim().toLowerCase();

  const filteredRows = rows.filter(row => {
    if (gradeSet.size > 0 && !gradeSet.has(row.grade)) {
      return false;
    }
    if (performanceSet.size > 0 && !performanceSet.has(row.classPerformance)) {
      return false;
    }
    if (searchKey && !row.className.toLowerCase().includes(searchKey)) {
      return false;
    }
    return true;
  });

  const sortDir = options.sortOrder === 'asc' ? 1 : -1;
  filteredRows.sort((a, b) => {
    if (options.sortField === 'className') {
      return sortDir * a.className.localeCompare(b.className);
    }
    if (options.sortField === 'totalQuiz') {
      if (a.totalQuiz === b.totalQuiz)
        return a.className.localeCompare(b.className);
      return sortDir * (a.totalQuiz - b.totalQuiz);
    }
    if (options.sortField === 'classAverage') {
      if (a.classAverage === b.classAverage)
        return a.className.localeCompare(b.className);
      return sortDir * (a.classAverage - b.classAverage);
    }
    if (a.classAverage === b.classAverage)
      return a.className.localeCompare(b.className);
    return sortDir * (a.classAverage - b.classAverage);
  });

  const totalCount = filteredRows.length;
  const start = (options.page - 1) * options.limit;
  const data = filteredRows.slice(start, start + options.limit).map(row => ({
    className: row.className,
    totalQuiz: row.totalQuiz,
    classAverage: row.classAverage,
    classPerformance: row.classPerformance,
  }));

  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(totalCount / options.limit),
      totalCount,
      limit: options.limit,
    },
  };
}

export async function getLowPerformingClasses(
  scope: QuizAnalyticsScope,
  options: {
    page: number;
    limit: number;
    sortField: string;
    sortOrder: 'asc' | 'desc';
  }
): Promise<{
  data: {
    grade: string;
    division: string;
    avgScore: number;
    studentsCount: number;
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
}> {
  const attemptMatch = buildAttemptMatchByStudentScope(scope);
  const quizMatchAfterLookup = buildQuizMatchAfterLookup(scope);
  const hasQuizFilters = Object.keys(quizMatchAfterLookup).length > 0;

  const pipeline: mongoose.PipelineStage[] = [
    { $match: attemptMatch },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: { path: '$quiz', preserveNullAndEmptyArrays: false } },
  ];
  if (hasQuizFilters) {
    pipeline.push({ $match: quizMatchAfterLookup });
  }
  pipeline.push(
    {
      $group: {
        _id: { grade: '$studentInfo.grade', division: '$studentInfo.division' },
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
        studentsCount: { $addToSet: '$studentInfo.etherId' },
      },
    },
    {
      $addFields: {
        avgScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100],
                },
                2,
              ],
            },
            0,
          ],
        },
        studentsCount: { $size: '$studentsCount' },
      },
    },
    { $sort: { [options.sortField]: options.sortOrder === 'asc' ? 1 : -1 } },
    {
      $facet: {
        metadata: [{ $count: 'totalCount' }],
        data: [
          { $skip: (options.page - 1) * options.limit },
          { $limit: options.limit },
          {
            $project: {
              _id: 0,
              grade: '$_id.grade',
              division: '$_id.division',
              avgScore: 1,
              studentsCount: 1,
            },
          },
        ],
      },
    }
  );

  const result = await StudentAttempt.aggregate(pipeline);
  const totalCount = result[0]?.metadata[0]?.totalCount ?? 0;
  const data = result[0]?.data ?? [];

  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(totalCount / options.limit),
      totalCount,
      limit: options.limit,
    },
  };
}

export async function getHighRiskStudents(
  scope: QuizAnalyticsScope,
  options: {
    threshold: number;
    page: number;
    limit: number;
    sortField: string;
    sortOrder: 'asc' | 'desc';
  }
): Promise<{
  data: {
    etherId: string;
    name: string;
    grade: string;
    division: string;
    avgScore: number;
    quizzesCompleted: number;
  }[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalCount: number;
    limit: number;
  };
}> {
  const scopeWithoutAttemptDate: QuizAnalyticsScope = {
    ...scope,
    startDate: undefined,
    endDate: undefined,
  };
  const attemptMatch = buildAttemptMatchByStudentScope(scopeWithoutAttemptDate);
  const quizMatchAfterLookup = buildQuizMatchAfterLookup(scope);
  if (scope.startDate || scope.endDate) {
    quizMatchAfterLookup['quiz.scheduleSettings.startDate'] = {
      ...(scope.startDate ? { $gte: moment(scope.startDate).toDate() } : {}),
      ...(scope.endDate
        ? { $lte: moment(scope.endDate).endOf('day').toDate() }
        : {}),
    };
  }
  const hasQuizFilters = Object.keys(quizMatchAfterLookup).length > 0;
  const sortDir = options.sortOrder === 'asc' ? 1 : -1;

  const pipeline: mongoose.PipelineStage[] = [
    { $match: attemptMatch },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quizId',
        foreignField: '_id',
        as: 'quiz',
      },
    },
    { $unwind: { path: '$quiz', preserveNullAndEmptyArrays: false } },
  ];
  if (hasQuizFilters) {
    pipeline.push({ $match: quizMatchAfterLookup });
  }
  pipeline.push(
    {
      $group: {
        _id: '$studentInfo.etherId',
        name: { $first: '$studentInfo.name' },
        grade: { $first: '$studentInfo.grade' },
        division: { $first: '$studentInfo.division' },
        totalPoints: { $sum: '$scoring.totalPoints' },
        maxPoints: { $sum: '$scoring.maxPoints' },
        quizzesCompleted: { $sum: 1 },
      },
    },
    {
      $addFields: {
        avgScore: {
          $cond: [
            { $gt: ['$maxPoints', 0] },
            {
              $round: [
                {
                  $multiply: [{ $divide: ['$totalPoints', '$maxPoints'] }, 100],
                },
                2,
              ],
            },
            0,
          ],
        },
      },
    },
    { $match: { avgScore: { $lt: options.threshold } } },
    { $sort: { [options.sortField]: sortDir, name: 1 } },
    {
      $facet: {
        metadata: [{ $count: 'totalCount' }],
        data: [
          { $skip: (options.page - 1) * options.limit },
          { $limit: options.limit },
          {
            $project: {
              _id: 0,
              etherId: '$_id',
              name: 1,
              grade: 1,
              division: 1,
              avgScore: 1,
              quizzesCompleted: 1,
            },
          },
        ],
      },
    }
  );

  const result = await StudentAttempt.aggregate(pipeline);
  const totalCount = result[0]?.metadata[0]?.totalCount ?? 0;
  const data = result[0]?.data ?? [];

  return {
    data,
    pagination: {
      currentPage: options.page,
      totalPages: Math.ceil(totalCount / options.limit),
      totalCount,
      limit: options.limit,
    },
  };
}
