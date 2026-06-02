type TeacherClassInfo = {
  subjects: string[];
  grade: string;
  division: string;
  section: string;
  isClassTeacher: boolean;
  id: string | null;
};

// export type ClassTeacherFor = TeacherClassInfo[];

export type User = {
  classes?: TeacherClassInfo[];
  classTeacherFor?: TeacherClassInfo[];
  etherId: string;
  name: string;
  email: string;
  role: string;
  school: string;
  curriculum?: string;
  grade?: string;
  division?: string;

  academicYear: {
    from: string;
    to: string;
    id: string;
  };
  isClassTeacher?: boolean;
};

type ReviewerNotificationPreference = {
  onDeck: boolean;
  push: boolean;
  email: boolean;
};

type ReviewerAcademicYear = {
  from: string;
  to: string;
};

type ReviewerCourseClassInfo = {
  subjects: string[];
  grade: string;
  division: string;
  section?: string;
  isClassTeacher?: boolean;
  board?: string;
};

type ReviewerCourseInfo = {
  academicYear: ReviewerAcademicYear;
  classes: ReviewerCourseClassInfo[];
  activityClubs?: string[];
  house?: string;
};

export type QuizReviewerUser = {
  _id: string;
  id: string;
  email: string;
  name: string;
  role: string;
  roles: string[];
  createdAt: string;
  updatedAt: string;
  __v: number;
  profile?: string;
  school: string;
  notificationPreference?: ReviewerNotificationPreference;
  gender?: string;
  courseInfo?: ReviewerCourseInfo[];
  status?: string;
  displayRole?: string | null;
  etherId?: string;
  children?: unknown[];
  pushTokens?: string[];
};

export type QuizReviewerUsersResponse = {
  data: QuizReviewerUser[];
};
