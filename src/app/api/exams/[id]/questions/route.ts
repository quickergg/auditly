import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { bulkQuestionsSchema } from "@/lib/validation/exam";
import { logAudit, AuditAction } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status !== "DRAFT") return jsonError("Cannot edit questions after publish", 409);

  const body = await req.json().catch(() => null);
  const parsed = bulkQuestionsSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  // Pre-transaction validation: at least 2 non-empty choices, correctChoice in non-empty set
  const choiceKeys = ["choiceA", "choiceB", "choiceC", "choiceD", "choiceE"] as const;
  const choiceLetters: Record<typeof choiceKeys[number], string> = {
    choiceA: "A", choiceB: "B", choiceC: "C", choiceD: "D", choiceE: "E",
  };
  const invalidQuestions: number[] = [];
  for (const q of parsed.data.questions) {
    const nonEmpty = choiceKeys.filter((k) => q[k].trim().length > 0);
    if (nonEmpty.length < 2) {
      invalidQuestions.push(q.number);
      continue;
    }
    const nonEmptyLetters = nonEmpty.map((k) => choiceLetters[k]);
    if (!nonEmptyLetters.includes(q.correctChoice)) {
      invalidQuestions.push(q.number);
    }
  }
  if (invalidQuestions.length > 0) {
    return jsonError("Validation failed", 400, {
      message: `Questions with invalid choices or answer: ${invalidQuestions.join(", ")}`,
    });
  }

  try {
    await prisma.$transaction([
      prisma.question.deleteMany({ where: { examId: exam.id } }),
      prisma.question.createMany({
        data: parsed.data.questions.map((q) => ({
          examId: exam.id,
          number: q.number,
          prompt: q.prompt,
          choiceA: q.choiceA, choiceB: q.choiceB, choiceC: q.choiceC,
          choiceD: q.choiceD, choiceE: q.choiceE,
          correctChoice: q.correctChoice,
          topic: q.topic ?? null,
          choicesMeta: q.choicesMeta ?? null,
          aiDifficulty: q.aiDifficulty ?? null,
          aiCognitiveLevel: q.aiCognitiveLevel ?? null,
        })),
      }),
    ]);
  } catch (err) {
    console.error("[questions POST] transaction failed:", err);
    return jsonError("Database error while saving questions.", 500);
  }

  logAudit({
    actorId:    auth.user.id,
    actorEmail: auth.user.email,
    actorRole:  auth.user.role,
    action:     AuditAction.QUESTIONS_SAVED,
    entityType: "Exam",
    entityId:   params.id,
    metadata:   { count: parsed.data.questions.length, examTitle: exam.title },
  }).catch((err) => console.error("[audit] QUESTIONS_SAVED log failed:", err));

  return NextResponse.json({ ok: true, count: parsed.data.questions.length });
}
