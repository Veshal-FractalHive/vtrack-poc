import { Request, Response } from 'express';
import * as studentAttemptService from '../services/db/student-attempts/student-attempts.js';
import * as quizService from '../services/db/quiz/quiz-service.js';
import { asyncHandler } from '../utils/async-handler.js';

export const getStudentQuizHoursSpent = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;
    const { subject = '' } = req.query;

    const studentQuizHoursSpent =
      await studentAttemptService.getStudentQuizHoursSpentByEtherId(
        etherId,
        subject as string
      );

    res.status(200).json({
      success: true,
      message: 'Student quiz hours spent fetched successfully!',
      data: studentQuizHoursSpent,
    });
  },
  'student-attempt-controller.getStudentQuizHoursSpent'
);

export const getStudentAverageScore = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;

    const studentAverageScore =
      await studentAttemptService.getStudentAverageScoreByEtherId(etherId);

    res.status(200).json({
      success: true,
      message: 'Student average score fetched successfully!',
      data: studentAverageScore,
    });
  },
  'student-attempt-controller.getStudentAverageScore'
);

export const getStudentStats = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;
    const studentStats =
      await studentAttemptService.getStudentQuizStatsByEtherId(etherId);
    res.status(200).json({
      success: true,
      message: 'Student stats fetched successfully!',
      data: studentStats,
    });
  },
  'student-attempt-controller.getStudentStats'
);

export const getStudentQuizStatsByQuizId = asyncHandler(
  async (req: Request, res: Response) => {
    const { quizId } = req.params;
    const studentQuizStats =
      await studentAttemptService.getStudentQuizStatsByQuizId(
        quizId,
        req.user.etherId
      );
    res.status(200).json({
      success: true,
      message: 'Student quiz stats fetched successfully!',
      data: studentQuizStats,
    });
  },
  'student-attempt-controller.getStudentQuizStatsByQuizId'
);

export const getStudentSubjectStats = asyncHandler(
  async (req: Request, res: Response) => {
    const studentSubjectStats =
      await studentAttemptService.getStudentSubjectStats(req.user.etherId);
    res.status(200).json({
      success: true,
      message: 'Student subject stats fetched successfully!',
      data: studentSubjectStats,
    });
  },
  'student-attempt-controller.getStudentSubjectStats'
);

export const getStudentSubjectStatsBySubject = asyncHandler(
  async (req: Request, res: Response) => {
    const { subject } = req.params;
    const studentSubjectStats =
      await studentAttemptService.getStudentSubjectStatsBySubject(
        subject as string,
        req.user.etherId
      );
    res.status(200).json({
      success: true,
      message: 'Student subject stats fetched successfully!',
      data: studentSubjectStats,
    });
  },
  'student-attempt-controller.getStudentSubjectStatsBySubject'
);

export const getTotalAttendedQuizzes = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId, school, curriculum, grade, division } = req.user;
    const { subject = '' } = req.query;
    const [totalAttendedQuizzes, totalQuizzes] = await Promise.all([
      studentAttemptService.getTotalAttendedQuizzes(
        etherId,
        school,
        curriculum as string,
        grade as string,
        division as string,
        subject as string
      ),
      quizService.getTotalQuizzesForStudent(
        school,
        curriculum as string,
        grade as string,
        division as string,
        subject as string
      ),
    ]);

    res.status(200).json({
      success: true,
      message: 'Total attended quizzes fetched successfully!',
      data: {
        totalAttendedQuizzes,
        totalQuizzes,
      },
    });
  },
  'student-attempt-controller.getTotalAttendedQuizzes'
);

export const getTotalQuizAverageTimeTaken = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId, school, curriculum, grade, division } = req.user;
    const totalQuizAverageTimeTaken =
      await studentAttemptService.getTotalQuizAverageTimeTaken(
        etherId,
        school,
        curriculum as string,
        grade as string,
        division as string
      );
    res.status(200).json({
      success: true,
      message: 'Total quiz average time taken fetched successfully!',
      data: totalQuizAverageTimeTaken,
    });
  },
  'student-attempt-controller.getTotalQuizAverageTimeTaken'
);
