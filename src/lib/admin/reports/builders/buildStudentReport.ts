import type { PrismaClient } from "@prisma/client";
import type { StudentRaw, StudentReportData, ReportMeta } from "@/lib/admin/reports/types";
import { computeStudentAnalytics } from "@/lib/admin/reports/analytics/computeStudentAnalytics";

export function normalizeStudentRaw(
  studentRow: {
    studentNumber: string; firstName: string; lastName: string; yearLevel: number;
    user: { email: string };
  },
  attemptRows: {
    percent: number | null; passed: boolean | null; enteredAt: Date | null;
    exam: { title: string; passingPercent: number; class: { name: string } };
  }[]
): StudentRaw {
  return {
    student: {
      studentNumber: studentRow.studentNumber,
      firstName:     studentRow.firstName,
      lastName:      studentRow.lastName,
      yearLevel:     studentRow.yearLevel,
      email:         studentRow.user.email,
    },
    attempts: attemptRows.map((a) => ({
      percent:   a.percent,
      passed:    a.passed,
      enteredAt: a.enteredAt,
      exam: {
        title:          a.exam.title,
        passingPercent: a.exam.passingPercent,
        class:          a.exam.class.name,
      },
    })),
  };
}

export async function buildStudentReport(
  studentId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<StudentReportData> {
  const [studentRow, attemptRows] = await Promise.all([
    prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentId },
      include: { user: { select: { email: true } } },
    }),
    prisma.examAttempt.findMany({
      where:   { studentId, status: "SUBMITTED" },
      select: {
        percent:   true,
        passed:    true,
        enteredAt: true,
        exam: {
          select: {
            title:          true,
            passingPercent: true,
            class: { select: { name: true } },
          },
        },
      },
      orderBy: { enteredAt: "asc" },
    }),
  ]);

  const raw       = normalizeStudentRaw(studentRow as never, attemptRows as never);
  const analytics = computeStudentAnalytics(raw);

  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
