import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { suggestAnswers, type QuestionInput, type ChunkWarning } from "@/lib/gemini-client";

export const runtime = "nodejs";

const questionSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  choices: z.record(z.string(), z.string()).refine(
    (c) => Object.keys(c).length >= 2,
    { message: "Each question must have at least 2 choices." }
  ),
});

const bodySchema = z.object({
  questions: z.array(questionSchema).min(1).max(200),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // ── API key guard ─────────────────────────────────────────────────────────
  if (!process.env.GEMINI_API_KEY) {
    return jsonError("AI suggestions are not configured on this server.", 503);
  }

  // ── Exam ownership ────────────────────────────────────────────────────────
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  // ── Parse body ────────────────────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid request body.";
    return jsonError(msg, 400);
  }

  // ── Deduplicate IDs (last-write-wins) ─────────────────────────────────────
  const dedupWarnings: ChunkWarning[] = [];
  const seen = new Set<string>();
  const questions: QuestionInput[] = [];

  for (const q of parsed.data.questions) {
    if (seen.has(q.id)) {
      dedupWarnings.push({
        id: q.id,
        chunk: 0,
        reason: `Duplicate row id "${q.id}" — earlier entry replaced.`,
      });
      const idx = questions.findIndex((x) => x.id === q.id);
      if (idx !== -1) questions.splice(idx, 1);
    }
    seen.add(q.id);
    questions.push(q);
  }

  // ── Call Gemini ───────────────────────────────────────────────────────────
  try {
    const result = await suggestAnswers(questions);
    return NextResponse.json({
      suggestions: result.suggestions,
      warnings: [...dedupWarnings, ...result.warnings],
    });
  } catch (err) {
    console.error("[suggest-answers] unexpected error:", err);
    return jsonError("AI suggestion service failed. Please try again.", 502);
  }
}
