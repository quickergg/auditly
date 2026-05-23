import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { updateExamSchema } from "@/lib/validation/exam";

export const runtime = "nodejs";

async function loadAndAuthorize(examId: string, facultyId: string | undefined) {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      class: true,
      _count: { select: { questions: true } },
    },
  });
  if (!exam) return { error: jsonError("Exam not found", 404) };
  if (exam.class.facultyId !== facultyId) return { error: jsonError("Forbidden", 403) };
  return { exam };
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const loaded = await loadAndAuthorize(params.id, auth.user.facultyId);
  if ("error" in loaded) return loaded.error;
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { questions: { orderBy: { number: "asc" } }, class: true },
  });
  return NextResponse.json({ exam });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const loaded = await loadAndAuthorize(params.id, auth.user.facultyId);
  if ("error" in loaded) return loaded.error;
  const body = await req.json().catch(() => null);
  const parsed = updateExamSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  // Guard: cannot publish with missing questions
  if (parsed.data.status === "PUBLISHED") {
    const { exam: current } = loaded;
    if (current._count.questions < current.totalItems) {
      return jsonError(
        `Cannot publish: only ${current._count.questions} of ${current.totalItems} questions have been entered.`,
        409
      );
    }
  }

  const exam = await prisma.exam.update({
    where: { id: params.id },
    data: parsed.data,
  });
  return NextResponse.json({ exam });
}
