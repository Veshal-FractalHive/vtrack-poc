import { asyncHandler } from '../utils/async-handler.js';
import { Request, Response } from 'express';
import { getEasyPlanSubjectsByMappedSubjects } from '../services/db/subject-mappers/subject-mapper-service.js';

export const getCurriculums = asyncHandler(
  async (req: Request, res: Response) => {
    const teacherCurriculums = new Set(
      req.user.classes?.map((item: any) => item.board)
    );

    res.status(200).json({
      success: true,
      message: 'Curriculums fetched successfully!',
      data: {
        curriculums: Array.from(teacherCurriculums).sort(
          (a: string, b: string) => a.localeCompare(b)
        ),
      },
    });
  },
  'teacher-classes-controller.getCurriculums'
);

export const getGrades = asyncHandler(async (req: Request, res: Response) => {
  // const data = await easyPlanService.getGradesFromEasyPlan(req.user.etherId);
  const grades = req.user.classes
    ?.filter((item: any) => item.board === req.params.curriculum)
    .map((item: any) => item.grade) || [];

  const data = Array.from(new Set(grades)).sort((a: string, b: string) => Number(a) - Number(b));

  res.status(200).json({
    success: true,
    message: 'Grades fetched successfully!',
    data,
  });
}, 'teacher-classes-controller.getGrades');

export const getDivisions = asyncHandler(
  async (req: Request, res: Response) => {
    const data: string[] = (req.user.classes ?? [])
      .filter(
        (item: any) =>
          item.board === req.params.curriculum &&
          item.grade === req.params.grade
      )
      .map((item: any) => item.division)
      .sort((a: string, b: string) => a.localeCompare(b));
    res.status(200).json({
      success: true,
      message: 'Divisions fetched successfully!',
      data: { divisions: data },
    });
  },
  'teacher-classes-controller.getDivisions'
);

export const getSubjects = asyncHandler(async (req: Request, res: Response) => {
  const teacherClassSubjects: string[] = (req.user.classes ?? [])
    .filter(
      (item: any) =>
        item.board === req.params.curriculum &&
        item.grade === req.params.grade &&
        item.division === req.params.division
    )
    .flatMap((item: any) =>
      (item.subjects ?? []).map((s: string) =>
        s
          .split(' ')
          .map((word: string) =>
            word.length === 0
              ? word
              : word[0].toUpperCase() + word.slice(1).toLowerCase()
          )
          .join(' ')
      )
    );

  const data = await getEasyPlanSubjectsByMappedSubjects({
    school: req.user.school ?? 'LOCAL',
    curriculum: req.params.curriculum,
    grade: req.params.grade,
    division: req.params.division,
    subjects: teacherClassSubjects,
  });

  res.status(200).json({
    success: true,
    message: 'Subjects fetched successfully!',
    data,
  });
}, 'teacher-classes-controller.getSubjects');
