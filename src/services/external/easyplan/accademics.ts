import axios from 'axios';
import { ChapterFilter, LessonPlanFilter } from '../../../types/config.js';
import { cleanResponse } from '../../../utils/helpers/clean-response.js';

export const getDivisionsFromEasyPlan = async (
  grade: string,
  etherId: string
) => {
  const response = await axios.get(
    `${process.env.EASYPLAN_API_URL}/divisions/${grade}`,
    {
      headers: {
        'x-api-key': process.env.EASY_ELEVATE_API_KEY,
        etherId,
        'Content-Type': 'application/json',
      },
    }
  );
  return cleanResponse(response);
};

export const getGradesFromEasyPlan = async (_etherId: string) => {
  // const response = await axios.get(`${process.env.EASYPLAN_API_URL}/grades`, {
  //   headers: {
  //     'x-api-key': process.env.EASY_ELEVATE_API_KEY,
  //     etherId,
  //     'Content-Type': 'application/json',
  //   },
  // });
  // return cleanResponse(response);
  return ['1', '2', '3', '4', '5'];
};

export const getSchoolsFromEasyPlan = async (etherId: string) => {
  const response = await axios.get(`${process.env.EASYPLAN_API_URL}/schools`, {
    headers: {
      'x-api-key': process.env.EASY_ELEVATE_API_KEY,
      etherId,
      'Content-Type': 'application/json',
    },
  });
  return cleanResponse(response);
};

export const getSubjectsFromEasyPlan = async (
  _curriculum: string,
  _grade: string,
  _division: string,
  _etherId: string
) => {
  // const response = await axios.get(
  //   `${process.env.EASYPLAN_API_URL}/subjects/${curriculum}/${grade}/${division}`,
  //   {
  //     headers: {
  //       'x-api-key': process.env.EASY_ELEVATE_API_KEY,
  //       etherId: etherId,
  //       'Content-Type': 'application/json',
  //     },
  //   }
  // );
  // return cleanResponse(response);
  return ['English', 'Mathematics', 'Science', 'Social Studies'];
};

export const getChaptersFromEasyPlan = async (
  filter: ChapterFilter,
  etherId: string
) => {
  const response = await axios.get(
    `${process.env.EASYPLAN_API_URL}/chapters/relevant`,
    {
      headers: {
        'x-api-key': process.env.EASY_ELEVATE_API_KEY,
        etherId: etherId,
        'Content-Type': 'application/json',
      },
      params: filter,
    }
  );
  return cleanResponse(response);
};

export const getLessonPlansFromEasyPlan = async (
  filter: LessonPlanFilter,
  etherId: string
) => {
  const response = await axios.post(
    `${process.env.EASYPLAN_API_URL}/lessonPlans/relevant`,
    {
      ...filter,
    },
    {
      headers: {
        'x-api-key': process.env.EASY_ELEVATE_API_KEY,
        etherId: etherId,
        'Content-Type': 'application/json',
      },
    }
  );

  return cleanResponse(response);
};

export const getCurriculumsFromEasyPlan = async (etherId: string) => {
  const response = await axios.get(
    `${process.env.EASYPLAN_API_URL}/curriculums`,
    {
      headers: {
        'x-api-key': process.env.EASY_ELEVATE_API_KEY,
        etherId: etherId,
        'Content-Type': 'application/json',
      },
    }
  );
  return cleanResponse(response);
};
