// src/lib/analytics/getAnalytics.ts
import { prisma } from "@/lib/db";
import { buildStudentRisk } from "./buildStudentRisk";
import { buildTopicMastery } from "./buildTopicMastery";
import { buildExamQuality }  from "./buildExamQuality";
import { buildInstitutionTrends } from "./buildInstitutionTrends";
import { buildTagTrends } from "./buildTagTrends";
import { buildCohortMetrics } from "./buildCohortMetrics";
import type {
  AnalyticsScope,
  DifficultyLevel, CognitiveLevel,
  AnswerRaw, ExamRaw, StudentRaw,
  StudentRiskReport, TopicMasteryResult, ExamQualityResult,
  AcademicYearRaw, TrendExamRaw, InstitutionTrendsResult,
  TagTrendAnswerRaw, TagTrendsResult,
  CohortMetrics,
} from "./types";
import type { PublicationStats } from "@/lib/insights/types";

// ── Normalisation helpers ────────────────────────────────────────────────────

const DIFFICULTY_SET = new Set<string>(["Easy", "Medium", "Hard"]);
const COGNITIVE_SET  = new Set<string>([
  "Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create",
]);

function normDifficulty(v: string | null): DifficultyLevel | null {
  return v && DIFFICULTY_SET.has(v) ? (v as DifficultyLevel) : null;
}

function normCognitive(v: string | null): CognitiveLevel | null {
  return v && COGNITIVE_SET.has(v) ? (v as CognitiveLevel) : null;
}

// ── Scope → Prisma WHERE helpers ─────────────────────────────────────────────

function studentWhere(scope: AnalyticsScope) {
  if (scope.type === "exam")    return { attempts: { some: { examId: scope.examId } } };
  if (scope.type === "class")   return { enrollments: { some: { classId: scope.classId } } };
  if (scope.type === "faculty") return { enrollments: { some: { class: { facultyId: scope.facultyId } } } };
  return {};
}

function attemptWhere(scope: AnalyticsScope) {
  const base = { status: "SUBMITTED" as const };
  if (scope.type === "exam")    return { ...base, examId: scope.examId };
  if (scope.type === "class")   return { ...base, exam: { classId: scope.classId } };
  if (scope.type === "faculty") return { ...base, exam: { class: { facultyId: scope.facultyId } } };
  return base;
}

function examWhere(scope: AnalyticsScope) {
  if (scope.type === "exam")    return { id: scope.examId };
  if (scope.type === "class")   return { classId: scope.classId };
  if (scope.type === "faculty") return { class: { facultyId: scope.facultyId } };
  return {};
}

// ── Public façade ─────────────────────────────────────────────────────────────

export async function getStudentRisk(scope: AnalyticsScope): Promise<StudentRiskReport> {
  const rows = await prisma.studentProfile.findMany({
    where: studentWhere(scope),
    select: {
      id:            true,
      firstName:     true,
      lastName:      true,
      studentNumber: true,
      attempts: {
        where:   attemptWhere(scope),
        orderBy: { enteredAt: "asc" },
        select: {
          percent: true,
          passed:  true,
          exam:    { select: { passingPercent: true } },
          answers: {
            select: {
              isCorrect: true,
              question:  { select: { aiCognitiveLevel: true, topic: true } },
            },
          },
        },
      },
    },
  });

  const students: StudentRaw[] = rows.map((r) => ({
    id:            r.id,
    name:          `${r.firstName} ${r.lastName}`,
    studentNumber: r.studentNumber,
    attempts: r.attempts.map((a) => ({
      percent:        a.percent,
      passed:         a.passed,
      passingPercent: a.exam.passingPercent,
    })),
    answers: r.attempts.flatMap((a) =>
      a.answers.map((ans) => ({
        isCorrect:      ans.isCorrect,
        cognitiveLevel: normCognitive(ans.question?.aiCognitiveLevel ?? null),
        topic:          ans.question?.topic ?? null,
      })),
    ),
  }));

  return buildStudentRisk(students);
}

export async function getTopicMastery(scope: AnalyticsScope): Promise<TopicMasteryResult> {
  const rows = await prisma.attemptAnswer.findMany({
    where: { attempt: attemptWhere(scope) },
    select: {
      isCorrect: true,
      question: {
        select: { topic: true, aiDifficulty: true, aiCognitiveLevel: true },
      },
    },
  });

  const answers: AnswerRaw[] = rows.map((r) => ({
    isCorrect:    r.isCorrect,
    topic:        r.question?.topic ?? null,
    aiDifficulty: normDifficulty(r.question?.aiDifficulty ?? null),
    aiCognitive:  normCognitive(r.question?.aiCognitiveLevel ?? null),
  }));

  return buildTopicMastery(answers);
}

export async function getExamQuality(scope: AnalyticsScope): Promise<ExamQualityResult[]> {
  const exams = await prisma.exam.findMany({
    where: examWhere(scope),
    select: {
      id:    true,
      title: true,
      questions: {
        select: {
          id:     true,
          number: true,
          attemptAnswers: {
            where:  { attempt: { status: "SUBMITTED" } },
            select: { isCorrect: true },
          },
        },
      },
    },
  });

  const examRaws: ExamRaw[] = exams.map((e) => ({
    id:    e.id,
    title: e.title,
    questions: e.questions.map((q) => ({
      number:       q.number,
      correctCount: q.attemptAnswers.filter((a) => a.isCorrect).length,
      totalAnswers: q.attemptAnswers.length,
    })),
  }));

  return buildExamQuality(examRaws);
}

export async function getInstitutionTrends(): Promise<InstitutionTrendsResult> {
  const [years, exams] = await Promise.all([
    prisma.academicYear.findMany({
      orderBy: { startsOn: "asc" },
      select:  { id: true, label: true, startsOn: true },
    }),
    prisma.exam.findMany({
      where: { status: { in: ["PUBLISHED", "CLOSED"] } },
      select: {
        resultsPublished: true,
        class: {
          select: {
            academicYear: {
              select: { id: true, label: true, startsOn: true },
            },
          },
        },
        attempts: {
          where:  { status: "SUBMITTED" },
          select: { passed: true, percent: true },
        },
      },
    }),
  ]);

  const yearRaws: AcademicYearRaw[] = years.map((y) => ({
    id:       y.id,
    label:    y.label,
    startsOn: y.startsOn,
  }));

  // class and academicYear are non-nullable FKs in the schema; filter guards against orphaned records
  const examRaws: TrendExamRaw[] = exams
    .filter((e) => e.class?.academicYear != null)
    .map((e) => ({
      academicYearId:    e.class.academicYear.id,
      resultsPublished:  e.resultsPublished,
      submittedAttempts: e.attempts.map((a) => ({
        passed:  a.passed,
        percent: a.percent,
      })),
    }));

  return buildInstitutionTrends(yearRaws, examRaws);
}

export async function getPublicationStats(
  scope: AnalyticsScope,
): Promise<PublicationStats> {
  const where = {
    status: { in: ["PUBLISHED", "CLOSED"] },
    ...examWhere(scope),
  };
  const [totalActive, published] = await Promise.all([
    prisma.exam.count({ where }),
    prisma.exam.count({ where: { ...where, resultsPublished: true } }),
  ]);
  return {
    totalActive,
    published,
    unpublished: totalActive - published,
    publicationRate: totalActive > 0 ? (published / totalActive) * 100 : null,
  };
}

export async function getFacultyTrends(facultyId: string): Promise<InstitutionTrendsResult> {
  const [years, exams] = await Promise.all([
    prisma.academicYear.findMany({
      orderBy: { startsOn: "asc" },
      select:  { id: true, label: true, startsOn: true },
    }),
    prisma.exam.findMany({
      where: {
        status: { in: ["PUBLISHED", "CLOSED"] },
        class: { facultyId },
      },
      select: {
        resultsPublished: true,
        class: {
          select: {
            academicYear: {
              select: { id: true, label: true, startsOn: true },
            },
          },
        },
        attempts: {
          where:  { status: "SUBMITTED" },
          select: { passed: true, percent: true },
        },
      },
    }),
  ]);

  const yearRaws: AcademicYearRaw[] = years.map((y) => ({
    id:       y.id,
    label:    y.label,
    startsOn: y.startsOn,
  }));

  // class and academicYear are non-nullable FKs in the schema; filter guards against orphaned records
  const examRaws: TrendExamRaw[] = exams
    .filter((e) => e.class?.academicYear != null)
    .map((e) => ({
      academicYearId:    e.class.academicYear.id,
      resultsPublished:  e.resultsPublished,
      submittedAttempts: e.attempts.map((a) => ({
        passed:  a.passed,
        percent: a.percent,
      })),
    }));

  return buildInstitutionTrends(yearRaws, examRaws);
}

export async function getCohortMetrics(scope: AnalyticsScope): Promise<CohortMetrics> {
  const [attempts, totalExams] = await Promise.all([
    prisma.examAttempt.findMany({
      where:  attemptWhere(scope),
      select: { percent: true, passed: true },
    }),
    prisma.exam.count({
      where: { status: { in: ["PUBLISHED", "CLOSED"] }, ...examWhere(scope) },
    }),
  ]);

  return buildCohortMetrics(
    attempts.map((a) => ({ percent: a.percent, passed: a.passed })),
    totalExams,
  );
}

export async function getFacultyTagTrends(facultyId: string): Promise<TagTrendsResult> {
  const rows = await prisma.attemptAnswer.findMany({
    where: {
      attempt: {
        status: "SUBMITTED",
        exam:   { class: { facultyId } },
      },
    },
    select: {
      isCorrect: true,
      question: {
        select: {
          topic:            true,
          aiDifficulty:     true,
          aiCognitiveLevel: true,
        },
      },
      attempt: {
        select: {
          exam: {
            select: {
              class: {
                select: {
                  academicYear: {
                    select: { id: true, label: true, startsOn: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const tagRows: TagTrendAnswerRaw[] = rows
    .filter((r) => r.attempt.exam.class.academicYear != null)
    .map((r) => {
      const year = r.attempt.exam.class.academicYear!;
      return {
        yearId:       year.id,
        yearLabel:    year.label,
        startsOn:     year.startsOn,
        isCorrect:    r.isCorrect,
        topic:        r.question?.topic        ?? null,
        aiDifficulty: normDifficulty(r.question?.aiDifficulty     ?? null),
        aiCognitive:  normCognitive(r.question?.aiCognitiveLevel  ?? null),
      };
    });

  return buildTagTrends(tagRows);
}
