import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { createAttemptSchema } from "@/lib/validation/attempt";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const parsed = createAttemptSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: { include: { enrollments: true } }, questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status === "DRAFT") return jsonError("Exam must be PUBLISHED before entering answers", 409);
  if (exam.questions.length !== exam.totalItems) return jsonError("Exam questions incomplete", 409);

  const enrolled = exam.class.enrollments.some((e) => e.studentId === parsed.data.studentId);
  if (!enrolled) return jsonError("Student not enrolled in this class", 409);

  try {
    const attempt = await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: parsed.data.studentId,
        answers: {
          create: exam.questions.map((q) => ({
            questionId: q.id,
            chosen: null,
            isCorrect: false,
          })),
        },
      },
    });
    return NextResponse.json({ attempt }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const existing = await prisma.examAttempt.findUnique({
        where: { examId_studentId: { examId: exam.id, studentId: parsed.data.studentId } },
      });
      return NextResponse.json({ attempt: existing }, { status: 200 });
    }
    throw e;
  }
}
