import type { PrismaClient } from "@prisma/client";
import type { ExamRaw, ExamReportData, ReportMeta, StudentSummary } from "@/lib/admin/reports/types";
import { computeExamAnalytics } from "@/lib/admin/reports/analytics/computeExamAnalytics";

export function normalizeExamRaw(
  examRow: {
    title: string; totalItems: number; passingPercent: number; publishedAt: Date | null;
    class: { name: string; code: string; academicYear: { label: string }; faculty: { firstName: string; lastName: string } };
  },
  attemptRows: { student: StudentSummary; score: number | null; percent: number | null; passed: boolean | null }[],
  questionRows: { number: number; topic: string | null; aiDifficulty: string | null; attemptAnswers: { isCorrect: boolean }[] }[]
): ExamRaw {
  return {
    exam: {
      title:          examRow.title,
      totalItems:     examRow.totalItems,
      passingPercent: examRow.passingPercent,
      publishedAt:    examRow.publishedAt,
      class: {
        name:          examRow.class.name,
        code:          examRow.class.code,
        academicYear:  examRow.class.academicYear.label,
      },
      faculty: {
        firstName: examRow.class.faculty.firstName,
        lastName:  examRow.class.faculty.lastName,
      },
    },
    attempts: attemptRows,
    questions: questionRows.map((q) => ({
      number:       q.number,
      topic:        q.topic,
      aiDifficulty: q.aiDifficulty,
      correctCount: q.attemptAnswers.filter((a) => a.isCorrect).length,
      totalAnswers: q.attemptAnswers.length,
    })),
  };
}

export async function buildExamReport(
  examId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<ExamReportData> {
  const [examRow, attemptRows, questionRows] = await Promise.all([
    prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      include: {
        class: { include: { faculty: true, academicYear: true } },
      },
    }),
    prisma.examAttempt.findMany({
      where: { examId, status: "SUBMITTED" },
      include: {
        student: {
          select: { studentNumber: true, firstName: true, lastName: true, yearLevel: true },
        },
      },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    prisma.question.findMany({
      where: { examId },
      select: {
        number:        true,
        topic:         true,
        aiDifficulty:  true,
        attemptAnswers: {
          where:  { attempt: { status: "SUBMITTED" } },
          select: { isCorrect: true },
        },
      },
      orderBy: { number: "asc" },
    }),
  ]);

  const raw       = normalizeExamRaw(examRow as never, attemptRows as never, questionRows);
  const analytics = computeExamAnalytics(raw);

  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
