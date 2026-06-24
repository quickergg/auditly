import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: { id: string; studentId: string } },
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const enrollment = await prisma.classEnrollment.findUnique({
    where: { classId_studentId: { classId: params.id, studentId: params.studentId } },
  });
  if (!enrollment) return jsonError("Student not enrolled in this class", 404);

  const attempts = await prisma.examAttempt.findMany({
    where: {
      studentId: params.studentId,
      exam: { classId: params.id },
    },
    include: {
      exam: {
        select: {
          id: true,
          title: true,
          totalItems: true,
          resultsPublished: true,
          status: true,
        },
      },
    },
    orderBy: { enteredAt: "desc" },
  });

  return NextResponse.json({
    attempts: attempts.map((a) => ({
      attemptId: a.id,
      examId: a.exam.id,
      examTitle: a.exam.title,
      examStatus: a.exam.status,
      totalItems: a.exam.totalItems,
      resultsPublished: a.exam.resultsPublished,
      attemptStatus: a.status,
      score: a.score,
      percent: a.percent,
      passed: a.passed,
      enteredAt: a.enteredAt?.toISOString() ?? null,
    })),
  });
}
