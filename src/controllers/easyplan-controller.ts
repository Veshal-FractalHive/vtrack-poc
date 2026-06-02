import { Request, Response } from 'express';
import { ChapterFilter, LessonPlanFilter } from '../types/config.js';
import * as easyPlanService from '../services/external/easyplan/accademics.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getCurriculums = asyncHandler(
  async (req: Request, res: Response) => {
    const data = await easyPlanService.getCurriculumsFromEasyPlan(
      req.user.etherId
    );

    res.status(200).json({
      success: true,
      message: 'Curriculums fetched successfully!',
      data,
    });
  },
  'easyplan-controller.getCurriculums'
);

export const getGrades = asyncHandler(async (req: Request, res: Response) => {
  const data = await easyPlanService.getGradesFromEasyPlan(req.user.etherId);

  res.status(200).json({
    success: true,
    message: 'Grades fetched successfully!',
    data,
  });
}, 'easyplan-controller.getGrades');

export const getDivisions = asyncHandler(
  async (req: Request, res: Response) => {
    const data = await easyPlanService.getDivisionsFromEasyPlan(
      req.params.grade,
      req.user.etherId
    );

    res.status(200).json({
      success: true,
      message: 'Curriculums fetched successfully!',
      data,
    });
  },
  'easyplan-controller.getDivisions'
);

export const getSubjects = asyncHandler(async (req: Request, res: Response) => {
  const data = await easyPlanService.getSubjectsFromEasyPlan(
    req.params.curriculum,
    req.params.grade,
    req.params.division,
    req.user.etherId
  );

  res.status(200).json({
    success: true,
    message: 'Curriculums fetched successfully!',
    data,
  });
}, 'easyplan-controller.getSubjects');

export const getSchools = asyncHandler(async (req: Request, res: Response) => {
  const data = await easyPlanService.getSchoolsFromEasyPlan(req.user.etherId);
  res.status(200).json({
    success: true,
    message: 'Schools fetched successfully!',
    data,
  });
}, 'easyplan-controller.getSchools');

export const getChapters = asyncHandler(async (req: Request, res: Response) => {
  const filter: ChapterFilter = {
    curriculum: req.query.curriculum as string,
    grade: req.query.grade as string,
    division: req.query.division as string,
    subject: req.query.subject as string,
  };
  const data = await easyPlanService.getChaptersFromEasyPlan(
    filter,
    req.user.etherId
  );
  res.status(200).json({
    success: true,
    message: 'Schools fetched successfully!',
    data,
  });
}, 'easyplan-controller.getChapters');

export const getLessonPlans = asyncHandler(
  async (req: Request, res: Response) => {
    const chapters = req.body.chapters ? req.body.chapters : [];

    const filter: LessonPlanFilter = {
      chapters: chapters as string[],
    };

    const data = await easyPlanService.getLessonPlansFromEasyPlan(
      filter,
      req.user.etherId
    );

    res.status(200).json({
      success: true,
      message: 'Lesson plans fetched successfully!',
      data,
    });
  },
  'easyplan-controller.getLessonPlans'
);
