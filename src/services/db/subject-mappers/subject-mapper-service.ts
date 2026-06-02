import SubjectMappers from '../../../models/db/subject-mappers-model.js';

type GetEasyPlanSubjectsParams = {
  school: string;
  curriculum: string;
  grade: string;
  division: string;
  subjects: string[];
};

export async function getEasyPlanSubjectsByMappedSubjects({
  school,
  curriculum,
  grade,
  division,
  subjects,
}: GetEasyPlanSubjectsParams): Promise<string[]> {
  if (subjects.length === 0) {
    return [];
  }

  const normalizedSchool = school?.trim().toUpperCase();
  const normalizedCurriculum = curriculum.trim().toUpperCase();
  const normalizedGrade = grade.trim();
  const normalizedDivision = division.trim().toUpperCase();
  const normalizedSubjects = subjects.map(subject => subject.toUpperCase());

  const query: Record<string, unknown> = {
    curriculum: normalizedCurriculum,
    grade: normalizedGrade,
    division: normalizedDivision,
    subject: { $in: normalizedSubjects },
  };

  if (normalizedSchool) {
    query.school = normalizedSchool;
  }

  const subjectMapperRows = await SubjectMappers.find(query, {
    easyPlanSubject: 1,
    _id: 0,
  }).lean();

  return Array.from(
    new Set(
      subjectMapperRows
        .map((row: { easyPlanSubject?: string }) => row.easyPlanSubject)
        .filter((subject): subject is string => Boolean(subject))
    )
  ).sort((a, b) => a.localeCompare(b));
}
