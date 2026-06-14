import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { difficultyEnum, cognitiveLevelEnum } from "@/lib/validation/exam";

export const runtime = "nodejs";

const applyTagsSchema = z.object({
  tags: z
    .array(
      z.object({
        id: z.string().min(1),
        topic: z.string().max(100).nullable().optional(),
        aiDifficulty: difficultyEnum.nullable().optional(),
        aiCognitiveLevel: cognitiveLevelEnum.nullable().optional(),
        capturedAt: z.string().datetime(),
      })
    )
    .min(1)
    .max(200),
  retagMode: z.boolean().default(false),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = applyTagsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  const { tags, retagMode } = parsed.data;

  // Fetch current questions for staleness check and ownership rule
  const questions = await prisma.question.findMany({
    where: { examId: exam.id },
    select: { id: true, topic: true, updatedAt: true },
  });
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  const validTags: typeof tags = [];
  const warnings: string[] = [];

  for (const tag of tags) {
    const q = questionMap.get(tag.id);
    if (!q) {
      warnings.push(`Question ${tag.id} no longer exists — skipped.`);
      continue;
    }
    // Staleness guard: advisory only — clock drift may cause false positives
    if (new Date(q.updatedAt) > new Date(tag.capturedAt)) {
      warnings.push(`Question ${tag.id} was modified after tagging — skipped (staleness guard).`);
      continue;
    }
    validTags.push(tag);
  }

  if (validTags.length === 0) {
    return NextResponse.json({ ok: true, updated: 0, warnings });
  }

  try {
    await prisma.$transaction(
      validTags.map((tag) =>
        prisma.question.update({
          where: { id: tag.id },
          data: {
            // topic: faculty-owned — AI fills only when null, unless retagMode
            ...(retagMode || questionMap.get(tag.id)!.topic === null
              ? { topic: tag.topic ?? null }
              : {}),
            aiDifficulty: tag.aiDifficulty ?? null,
            aiCognitiveLevel: tag.aiCognitiveLevel ?? null,
          },
        })
      )
    );
  } catch (err) {
    console.error("[apply-tags] transaction failed:", err);
    return jsonError("Failed to apply tags.", 500);
  }

  return NextResponse.json({ ok: true, updated: validTags.length, warnings });
}
