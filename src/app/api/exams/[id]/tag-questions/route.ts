import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { tagQuestions } from "@/lib/gemini-client";

export const runtime = "nodejs";

const tagRequestSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().min(1),
        prompt: z.string().min(1),
        choices: z.record(z.string()),
      })
    )
    .min(1)
    .max(200),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  if (!process.env.GEMINI_API_KEY) {
    return jsonError("AI tagging is not configured on this server.", 503);
  }

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = tagRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  try {
    const result = await tagQuestions(parsed.data.questions);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[tag-questions] failed:", err);
    return jsonError("AI tagging service unavailable.", 502);
  }
}
