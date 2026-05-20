import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const studentId = auth.user.studentId!;

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId, status: "SUBMITTED" },
    include: { exam: { include: { class: true } } },
    orderBy: { enteredAt: "asc" },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId: auth.user.id, readAt: null },
  });

  const passCount = attempts.filter((a) => a.passed).length;
  const failCount = attempts.filter((a) => !a.passed).length;
  const overallAvg = attempts.length
    ? attempts.reduce((s, a) => s + (a.percent ?? 0), 0) / attempts.length
    : null;

  const latest = attempts.length ? attempts[attempts.length - 1] : null;
  const scoreTrend = attempts.slice(-10).map((a) => ({
    label: a.exam.title,
    percent: a.percent ?? 0,
    passed: a.passed ?? false,
    date: a.enteredAt,
  }));

  return NextResponse.json({
    overallAvg,
    passCount,
    failCount,
    unreadCount,
    scoreTrend,
    latest: latest
      ? {
          id: latest.id,
          examTitle: latest.exam.title,
          classCode: latest.exam.class.code,
          score: latest.score,
          totalItems: latest.exam.totalItems,
          percent: latest.percent,
          passed: latest.passed,
          date: latest.enteredAt,
        }
      : null,
  });
}
