import type { PrismaClient } from "@prisma/client";
import type { ClassRaw, ClassReportData, ReportMeta, StudentSummary } from "@/lib/admin/reports/types";
import { computeClassAnalytics } from "@/lib/admin/reports/analytics/computeClassAnalytics";

export function normalizeClassRaw(
  classRow: {
    name: string; code: string;
    faculty: { firstName: string; lastName: string };
    academicYear: { label: string };
  },
  enrollmentRows: { studentId: string; student: StudentSummary }[],
  attemptRows: {
    studentId: string; examId: string; percent: number | null; passed: boolean | null;
    exam: { id: string; title: string; passingPercent: number };
  }[]
): ClassRaw {
  // Build a map from Prisma StudentProfile.id → studentNumber
  const idToNumber = new Map<string, string>(
    enrollmentRows.map((e) => [e.studentId, e.student.studentNumber])
  );

  const students: StudentSummary[] = enrollmentRows.map((e) => e.student);

  // Derive unique exams from attempt rows (preserving order of first appearance)
  const examMap = new Map<string, { id: string; title: string; passingPercent: number }>();
  for (const a of attemptRows) {
    if (!examMap.has(a.exam.id)) examMap.set(a.exam.id, a.exam);
  }
  const exams = Array.from(examMap.values());

  const attempts = attemptRows.map((a) => ({
    studentNumber: idToNumber.get(a.studentId) ?? a.studentId,
    examId:        a.examId,
    percent:       a.percent,
    passed:        a.passed,
  }));

  return {
    class: {
      name:         classRow.name,
      code:         classRow.code,
      academicYear: classRow.academicYear.label,
      faculty:      { firstName: classRow.faculty.firstName, lastName: classRow.faculty.lastName },
    },
    students,
    exams,
    attempts,
  };
}

export async function buildClassReport(
  classId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<ClassReportData> {
  const [classRow, enrollmentRows, attemptRows] = await Promise.all([
    prisma.class.findUniqueOrThrow({
      where: { id: classId },
      include: { faculty: true, academicYear: true },
    }),
    prisma.classEnrollment.findMany({
      where: { classId },
      include: {
        student: {
          select: { studentNumber: true, firstName: true, lastName: true, yearLevel: true },
        },
      },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    prisma.examAttempt.findMany({
      where: { exam: { classId }, status: "SUBMITTED" },
      select: {
        studentId: true,
        examId:    true,
        percent:   true,
        passed:    true,
        exam: { select: { id: true, title: true, passingPercent: true } },
      },
    }),
  ]);

  const raw       = normalizeClassRaw(classRow as never, enrollmentRows as never, attemptRows as never);
  const analytics = computeClassAnalytics(raw);

  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
