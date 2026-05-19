import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { putAnswersSchema } from "@/lib/validation/attempt";

export const runtime = "nodejs";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: { exam: { include: { class: true, questions: true } }, answers: true },
  });
  if (!attempt) return jsonError("Attempt not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status === "SUBMITTED") return jsonError("Attempt already submitted", 409);

  const body = await req.json().catch(() => null);
  const parsed = putAnswersSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const validQ = new Set(attempt.exam.questions.map((q) => q.id));
  for (const a of parsed.data.answers) {
    if (!validQ.has(a.questionId)) return jsonError("Unknown questionId", 400);
  }

  await prisma.$transaction(
    parsed.data.answers.map((a) =>
      prisma.attemptAnswer.update({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: a.questionId } },
        data: { chosen: a.chosen },
      })
    )
  );
  return NextResponse.json({ ok: true });
}
