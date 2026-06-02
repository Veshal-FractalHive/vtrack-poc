import axios from 'axios';

export const getAllStudents = async ({
  school,
  grade,
  division,
  role = 'currentStudent',
}: {
  school: string;
  grade: string;
  division: string;
  role?: string;
}) => {
  const response = await axios.get(
    `${process.env.ETHER_BASE_URL}/users/public`,
    {
      params: { school, grade, division, role },
      headers: {
        Authorization: `Bearer ${process.env.ETHER_USER_AUTHORIZATION_TOKEN}`,
        Client: process.env.CLIENT_ID ?? 'ELEVATE',
        'Content-Type': 'application/json',
      },
    }
  );
  return response.data;
};

export type ClassPair = { grade: string; division: string };

/**
 * Unique enrolled students across multiple (grade, division) classes (Ether public API).
 */
export async function sumEnrolledStudentsAcrossClassPairs(
  school: string,
  pairs: ClassPair[]
): Promise<number> {
  const seen = new Set<string>();
  for (const { grade, division } of pairs) {
    if (!grade?.trim() || !division?.trim()) continue;
    const list = await getAllStudents({
      school,
      grade: grade.trim(),
      division: division.trim(),
    });
    if (!Array.isArray(list)) continue;
    for (const row of list) {
      if (
        row &&
        typeof row === 'object' &&
        'etherId' in row &&
        typeof (row as { etherId?: string }).etherId === 'string'
      ) {
        seen.add((row as { etherId: string }).etherId);
      }
    }
  }
  return seen.size;
}
