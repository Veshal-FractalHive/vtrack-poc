import axios from 'axios';
import logger from '../../../config/logger.js';
import { AppError } from '../../../utils/AppError.js';
import {
  generateKey,
  getCache,
  setCache,
} from '../../../utils/cache/node-cache.js';
import { User } from '../../../types/user-types.js';

type AcademicYear = {
  from: string;
  to: string;
  id: string | null;
};

type ClassInfo = {
  subjects: string[];
  grade: string;
  division: string;
  section: string;
  isClassTeacher: boolean;
  id: string | null;
};

type CourseInfo = {
  academicYear: AcademicYear;
  classes: ClassInfo[];
  id: string | null;
};

type ExternalUser = {
  courseInfo: CourseInfo[];
};

type LatestAcademicYearResult = {
  academicYear: AcademicYear;
  classes: ClassInfo[];
  classTeacherFor: ClassInfo[];
} | null;

export function getLatestAcademicYearInfo(
  data: ExternalUser
): LatestAcademicYearResult {
  if (!data?.courseInfo?.length) return null;

  const currentDate = new Date();
  const latest = data.courseInfo.find(
    ({ academicYear: { from, to } }) =>
      currentDate >= new Date(from) && currentDate <= new Date(to)
  );
  if (!latest) return null;

  if (!latest?.classes) {
    return {
      academicYear: latest.academicYear,
      classes: [],
      classTeacherFor: [],
    };
  }

  const classTeacherFor = latest.classes.filter(
    cls => cls.isClassTeacher === true
  );

  return {
    academicYear: latest.academicYear,
    classes: latest.classes,
    classTeacherFor,
  };
}

export async function fetchUserDetailsByEtherId(
  etherId: string
): Promise<User> {
  try {
    logger.info(`Fetching user details for Ether ID: ${etherId}`);
    if (!etherId) {
      throw new AppError('Ether ID is required', 400);
    }

    const cacheKey = generateKey(`${etherId}:user:details`);
    const cachedData = getCache<User>(cacheKey);
    if (cachedData) {
      logger.info(`Returning cached user details for Ether ID: ${etherId}`);
      return cachedData;
    }

    let responseData = null;

    try {
      responseData = await axios.get(
        `${process.env.ETHER_USER_API}${etherId}`,
        {
          headers: {
            Authorization: `Bearer ${process.env.ETHER_USER_AUTHORIZATION_TOKEN}`,
            Client: process.env.CLIENT_ID,
            'Content-Type': 'application/json',
          },
        }
      );
    } catch (error: unknown) {
      if (error instanceof Error) {
        logger.error(`Ether User API Error: ${error.message}`);
      }
    }

    if (responseData?.data == null) {
      throw new AppError('User not found', 404);
    }

    const latestInfo = getLatestAcademicYearInfo(responseData?.data);

    const academicYear = latestInfo?.academicYear;

    if (academicYear) {
      academicYear.from = academicYear.from.split('-')[0];
      academicYear.to = academicYear.to.split('-')[0];
    }

    const role = responseData?.data?.easyplanRole;
    const roles = responseData?.data?.roles;
    console.log(roles, 'roles', role, 'role');
    let schools = null;

    if (role === 'admin' || roles.includes('quizReviewer')) {
      schools =
        responseData?.data?.schools?.length > 0
          ? responseData?.data?.schools
          : [responseData?.data?.school];
    }

    const normalizedSchool = Array.isArray(schools)
      ? ((schools.filter(Boolean)[0] as string | undefined) ?? '')
      : ((schools as string | null) ?? responseData?.data?.school ?? '');

    const user = {
      etherId: etherId,
      // Admin may have multiple schools; normalize to a single school string for scoping/filtering.
      school: normalizedSchool,
      role: role,
      name: responseData?.data?.name,
      email: responseData?.data?.email,
      profile: responseData?.data?.profile,

      academicYear: {
        from: academicYear?.from || '',
        to: academicYear?.to || '',
        id: academicYear?.id || '',
      },

      classes: latestInfo?.classes || [],

      isClassTeacher: (latestInfo?.classTeacherFor?.length ?? 0) > 0,
      classTeacherFor: latestInfo?.classTeacherFor || [],

      ...(role === 'student' && {
        curriculum: responseData?.data?.courseInfo?.[0]?.curriculum || 'CBSE',
        grade: responseData?.data?.courseInfo?.[0]?.grade,
        division: responseData?.data?.courseInfo?.[0]?.division,
      }),
      ...(role === 'teacher' && {
        grade:
          latestInfo?.classTeacherFor?.[0]?.grade ||
          latestInfo?.classes?.[0]?.grade ||
          '',
        division:
          latestInfo?.classTeacherFor?.[0]?.division ||
          latestInfo?.classes?.[0]?.division ||
          '',
        curriculum: responseData?.data?.courseInfo?.[0]?.curriculum || 'CBSE',
      }),
    };

    setCache(cacheKey, user, 1800); // 30 minutes
    logger.info(`User details cached successfully for Ether ID: ${etherId}`);

    return user;
  } catch (error) {
    logger.error('Error in user-service.getUserByEtherId:');
    throw error;
  }
}
