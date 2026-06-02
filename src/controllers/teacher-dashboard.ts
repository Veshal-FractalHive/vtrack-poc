import { Request, Response } from 'express';
import moment from 'moment';
import { fetchSubjectMappersFromEasyPlan } from '../services/external/easyplan/subject-mappers.js';
import * as quizService from '../services/db/quiz/quiz-service.js';
import { extractSubjectsFromMappers } from '../models/helpers/subject-extractor.js';
import { PaginationInfo } from '../types/express.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getTeacherDashboardData = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      etherId,
      school,
      curriculum = 'CBSE',
      grade = '',
      division = '',
      academicYear,
      isClassTeacher = false,
    } = req.user;

    const { page, limit, sortField, sortOrder } =
      req.pagination as PaginationInfo;
    const searchQuery = req.query.searchQuery as string;

    let startDate = req.query.startDate as string | undefined;
    let endDate = req.query.endDate as string | undefined;

    if (!startDate && !endDate) {
      // Default: last 7 days
      startDate = moment().subtract(7, 'days').startOf('day').toISOString();
      endDate = moment().endOf('day').toISOString();
    } else if (startDate && !endDate) {
      // Single-day filter
      startDate = moment(startDate).startOf('day').toISOString();
      endDate = moment(startDate).endOf('day').toISOString();
    } else if (!startDate && endDate) {
      // 7 days before endDate
      startDate = moment(endDate)
        .subtract(7, 'days')
        .startOf('day')
        .toISOString();
      endDate = moment(endDate).endOf('day').toISOString();
    } else {
      // Both provided
      startDate = moment(startDate).startOf('day').toISOString();
      endDate = moment(endDate).endOf('day').toISOString();
    }

    const querySubject = req.query.subject as string;
    let subjects: string[] = [];

    if (!querySubject) {
      const subjectMappersResponse = await fetchSubjectMappersFromEasyPlan(
        req.user.etherId
      );
      subjects = extractSubjectsFromMappers(
        subjectMappersResponse,
        isClassTeacher,
        grade,
        division
      );
    } else {
      subjects = [querySubject];
    }

    const quizData = await quizService.getQuizDataForTeacherDashboard(
      etherId,
      school,
      curriculum,
      grade,
      division,
      academicYear,
      subjects,
      searchQuery,
      isClassTeacher,
      page,
      limit,
      startDate,
      endDate,
      sortField,
      sortOrder
    );

    res.status(200).json({
      success: true,
      message: 'Teacher dashboard data fetched successfully!',
      data: quizData,
    });
  },
  'teacher-dashboard.getTeacherDashboardData'
);
