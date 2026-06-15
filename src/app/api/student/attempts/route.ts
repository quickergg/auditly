import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId: auth.user.studentId!, status: "SUBMITTED" },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
    },
    orderBy: { enteredAt: "desc" },
  });

  return NextResponse.json({
    attempts: attempts.map((a) => ({
      id: a.id,
      examId: a.examId,
      examTitle: a.exam.title,
      className: a.exam.class.name,
      classCode: a.exam.class.code,
      facultyName: `${a.exam.class.faculty.lastName}, ${a.exam.class.faculty.firstName}`,
      score: a.score,
      totalItems: a.exam.totalItems,
      percent: a.percent,
      passed: a.passed,
      date: a.enteredAt,
      resultsPublished: a.exam.resultsPublished,
      resultsPublishedAt: a.exam.resultsPublishedAt,
    })),
  });
}
