import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      feedback: true,
    },
  });
  if (!attempt) return jsonError("Not found", 404);
  if (attempt.studentId !== auth.user.studentId) return jsonError("Forbidden", 403);
  if (attempt.status !== "SUBMITTED") return jsonError("Result not available", 403);
  if (!attempt.exam.resultsPublished) {
    return NextResponse.json({
      pending: true,
      examTitle: attempt.exam.title,
      enteredAt: attempt.enteredAt,
      // enteredAt shown intentionally — tells student when their paper was checked
      // No score, percent, passed, answers, isCorrect, topic breakdown, or feedback
    });
  }

  // Build topic breakdown grouped by question.topic
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const bucket = topicMap.get(topic) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (ans.isCorrect) bucket.correct += 1;
    topicMap.set(topic, bucket);
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({ topic, correct, total }))
    .sort((a, b) => b.correct / b.total - a.correct / a.total);

  return NextResponse.json({
    attempt: {
      id: attempt.id,
      score: attempt.score,
      percent: attempt.percent,
      passed: attempt.passed,
      date: attempt.enteredAt,
    },
    exam: {
      title: attempt.exam.title,
      totalItems: attempt.exam.totalItems,
      passingPercent: attempt.exam.passingPercent,
      className: attempt.exam.class.name,
      classCode: attempt.exam.class.code,
      facultyName: `${attempt.exam.class.faculty.firstName} ${attempt.exam.class.faculty.lastName}`,
    },
    // correctChoice intentionally omitted to protect the answer key
    answers: attempt.answers.map((a) => ({
      number: a.question.number,
      topic: a.question.topic ?? null,
      chosen: a.chosen,
      isCorrect: a.isCorrect,
    })),
    topicBreakdown,
    feedback: attempt.feedback
      ? {
          remarks: attempt.feedback.remarks,
          recommendations: attempt.feedback.recommendations,
          remediation: attempt.feedback.remediation,
          createdAt: attempt.feedback.createdAt,
        }
      : null,
  });
}
