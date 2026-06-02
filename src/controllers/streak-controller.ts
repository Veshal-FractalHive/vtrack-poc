import { Request, Response } from 'express';
import * as streakService from '../services/db/streak/streak-service.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getStudentStreak = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;
    const studentStreak =
      await streakService.getStudentStreakByEtherId(etherId);
    res.status(200).json({
      success: true,
      message: 'Student streak fetched successfully!',
      data: studentStreak,
    });
  },
  'streak-controller.getStudentStreak'
);

export const upsertStudentStreak = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      etherId = '',
      name = '',
      email = '',
      school = '',
      curriculum = '',
      grade = '',
      division = '',
    } = req.user;
    const { streakData } = req.body;

    const studentStreak = await streakService.upsertStudentStreak(
      {
        etherId,
        name,
        email,
        school,
        curriculum,
        grade,
        division,
      },
      streakData
    );

    if (!studentStreak) {
      res.status(200).json({
        success: true,
        message: 'Student streak not found!',
        data: null,
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Student streak upserted successfully!',
      data: studentStreak,
    });
  },
  'streak-controller.upsertStudentStreak'
);
