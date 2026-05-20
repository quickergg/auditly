import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { patchQuestionSchema } from "@/lib/validation/exam";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; qid: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status !== "DRAFT") return jsonError("Cannot edit questions after publish", 409);

  const question = await prisma.question.findUnique({ where: { id: params.qid } });
  if (!question || question.examId !== params.id) return jsonError("Question not found", 404);

  const body = await req.json().catch(() => null);
  const parsed = patchQuestionSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const updated = await prisma.question.update({
    where: { id: params.qid },
    data: parsed.data,
  });

  return NextResponse.json({ question: updated });
}

export async function GET(
  _req: Request,
  { params }: { params: { id: string; qid: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const question = await prisma.question.findUnique({ where: { id: params.qid } });
  if (!question || question.examId !== params.id) return jsonError("Question not found", 404);

  // Expose correctChoice to the owning faculty only
  return NextResponse.json({ question });
}
