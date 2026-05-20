import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

const feedbackSchema = z.object({
  remarks: z.string().max(2000).optional(),
  recommendations: z.string().max(2000).optional(),
  remediation: z.string().max(2000).optional(),
});

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: { exam: { include: { class: true } }, feedback: true },
  });
  if (!attempt) return jsonError("Not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  return NextResponse.json({ feedback: attempt.feedback ?? null });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: {
      exam: { include: { class: true } },
      student: { include: { user: true } },
      feedback: true,
    },
  });
  if (!attempt) return jsonError("Not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status !== "SUBMITTED") return jsonError("Attempt not submitted", 400);

  const body = await req.json().catch(() => null);
  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const isNew = !attempt.feedback;
  const feedback = await prisma.attemptFeedback.upsert({
    where: { attemptId: params.id },
    create: {
      attemptId: params.id,
      facultyId: auth.user.facultyId!,
      ...parsed.data,
    },
    update: { ...parsed.data },
  });

  if (isNew) {
    await prisma.notification.create({
      data: {
        userId: attempt.student.userId,
        type: "FEEDBACK_ADDED",
        payload: JSON.stringify({
          examTitle: attempt.exam.title,
          attemptId: attempt.id,
        }),
      },
    });
  }

  return NextResponse.json({ feedback }, { status: isNew ? 201 : 200 });
}
