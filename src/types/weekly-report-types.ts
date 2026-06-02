export interface ReportSchedule {
  school: string;
  curriculum: string;
  grade: string;
  division: string[];
  scheduleDay: string;
  scheduleTime: string;
  status?: string;
  userInfo: {
    name: string;
    email: string;
    createdBy: string;
    updatedBy: string;
  };
}

export type UpdateReportSchedule = Partial<
  Omit<ReportSchedule, '_id' | 'createdAt' | 'updatedAt' | 'userInfo'>
> & {
  userInfo?: Partial<ReportSchedule['userInfo']>;
};
