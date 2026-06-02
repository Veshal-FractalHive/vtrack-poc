type SubjectMapper = {
  grade?: string;
  division?: string;
  easyPlanSubject: string;
  [key: string]: unknown;
};

export function extractSubjectsFromMappers(
  subjectMappersResponse: unknown,
  isClassTeacher: boolean,
  grade: string,
  division: string,
  fallbackSubject?: string
): string[] {
  const subjectMappers = Array.isArray(subjectMappersResponse)
    ? subjectMappersResponse
    : (subjectMappersResponse as { subjectMappers?: unknown[] })
        ?.subjectMappers || [];

  let subjects: string[] = [];

  if (isClassTeacher && grade && division) {
    subjects = [
      ...new Set(
        (subjectMappers as SubjectMapper[])
          .filter(
            mapper => mapper.grade === grade && mapper.division === division
          )
          .map(mapper => mapper.easyPlanSubject)
          .filter((subject): subject is string => typeof subject === 'string')
      ),
    ];
  } else {
    subjects = [
      ...new Set(
        (subjectMappers as SubjectMapper[])
          .map(mapper => mapper.easyPlanSubject)
          .filter((subject): subject is string => typeof subject === 'string')
      ),
    ];
  }

  if (subjects.length === 0 && fallbackSubject) {
    subjects = [fallbackSubject];
  }

  return subjects;
}
