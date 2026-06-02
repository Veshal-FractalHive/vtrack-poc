import axios from 'axios';
import logger from '../../config/logger.js';
import type { QuizReviewerUsersResponse } from '../../types/user-types.js';

export const getAllQuizReviewers = async ({
  school,
}: {
  school: string;
}): Promise<QuizReviewerUsersResponse | undefined> => {
  try {
    const responseData = await axios.get<QuizReviewerUsersResponse>(
      `${process.env.ETHER_BASE_URL}/external/users?school=${school}&role=quizReviewer`,
      {
        headers: {
          Authorization: `Bearer ${process.env.ETHER_USER_AUTHORIZATION_TOKEN}`,
          Client: process.env.CLIENT_ID,
          'Content-Type': 'application/json',
        },
      }
    );
    return responseData.data;
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(`Ether User API Error: ${error.message}`);
    }
  }
};
