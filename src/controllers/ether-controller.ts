import { Request, Response } from 'express';
import * as studentAttemptService from '../services/db/student-attempts/student-attempts.js';
import { asyncHandler } from '../utils/index.js';

export const getStudentScores = asyncHandler(
  async (req: Request, res: Response) => {
    const { studentEtherId, academicYear: academicYearParam } = req.params;

    const [from, to] = academicYearParam.split('-');

    if (!from || !to) {
      return res.status(400).json({
        error:
          'Invalid academic year format. Expected format: YYYY-YYYY (e.g., 2025-2026)',
      });
    }

    const studentScores = await studentAttemptService.getStudentScoresByEtherId(
      studentEtherId,
      { from, to }
    );

    res.status(200).json({
      success: true,
      message: 'Student scores fetched successfully!',
      data: studentScores,
    });
  },
  'ether-controller.getStudentScores'
);
