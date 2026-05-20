import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { score, type Choice } from "@/lib/scoring";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: {
      exam: { include: { class: true, questions: true } },
      answers: true,
      student: { include: { user: true } },
    },
  });
  if (!attempt) return jsonError("Attempt not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status === "SUBMITTED") return jsonError("Already submitted", 409);

  const key = new Map<string, Choice>(
    attempt.exam.questions.map((q) => [q.id, q.correctChoice as Choice])
  );
  const result = score(
    attempt.answers.map((a) => ({ questionId: a.questionId, chosen: (a.chosen as Choice | null) })),
    key,
    attempt.exam.passingPercent
  );

  await prisma.$transaction([
    ...result.marked.map((m) =>
      prisma.attemptAnswer.update({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: m.questionId } },
        data: { isCorrect: m.isCorrect },
      })
    ),
    prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        score: result.rawScore,
        percent: result.percent,
        passed: result.passed,
        status: "SUBMITTED",
        enteredAt: new Date(),
        enteredByFacultyId: auth.user.facultyId!,
      },
    }),
    prisma.notification.create({
      data: {
        userId: attempt.student.userId,
        type: "RESULT_RELEASED",
        payload: JSON.stringify({
          examTitle: attempt.exam.title,
          examId: attempt.examId,
          attemptId: attempt.id,
          score: result.rawScore,
          percent: result.percent,
          passed: result.passed,
        }),
      },
    }),
  ]);

  return NextResponse.json({
    attemptId: attempt.id,
    score: result.rawScore,
    percent: result.percent,
    passed: result.passed,
  });
}
