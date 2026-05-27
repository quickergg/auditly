import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { confirmUploadSchema } from "@/lib/validation/omr";
import { score, type Choice } from "@/lib/scoring";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // Verify upload ownership
  const upload = await prisma.omrUpload.findUnique({
    where: { id: params.id },
    select: { id: true, examId: true, facultyId: true, status: true },
  });
  if (!upload) return jsonError("Upload not found", 404);
  if (upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (upload.status === "SAVED") return jsonError("Upload already confirmed", 409);

  const body = await req.json().catch(() => null);
  const parsed = confirmUploadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  // Load exam with all questions
  const exam = await prisma.exam.findUnique({
    where: { id: upload.examId },
    include: { questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) return jsonError("Exam not found", 404);

  // Build answer key: questionId → correct choice
  const answerKey = new Map<string, Choice>(
    exam.questions.map((q) => [q.id, q.correctChoice as Choice])
  );

  // Load requested sheets and verify they belong to this upload
  const sheets = await prisma.omrSheet.findMany({
    where: {
      id: { in: parsed.data.sheetIds },
      uploadId: upload.id,
    },
  });

  if (sheets.length !== parsed.data.sheetIds.length) {
    return jsonError("One or more sheet IDs not found in this upload", 400);
  }

  const saved: string[] = [];
  const skipped: { sheetId: string; reason: string }[] = [];

  await prisma.$transaction(async (tx) => {
    for (const sheet of sheets) {
      if (!sheet.matchedStudentId) {
        skipped.push({ sheetId: sheet.id, reason: "No student assigned" });
        continue;
      }

      const rawAnswers = JSON.parse(sheet.rawAnswers) as Record<string, string | null>;

      const attemptAnswers = exam.questions.map((q) => ({
        questionId: q.id,
        chosen: (rawAnswers[String(q.number)] ?? null) as Choice | null,
      }));

      const result = score(attemptAnswers, answerKey, exam.passingPercent);

      // Delete any existing attempt (overwrite semantics)
      await tx.examAttempt.deleteMany({
        where: { examId: exam.id, studentId: sheet.matchedStudentId! },
      });

      // Load student userId for notification
      const student = await tx.studentProfile.findUnique({
        where: { id: sheet.matchedStudentId! },
        select: { userId: true },
      });

      // Create new attempt with answers
      const attempt = await tx.examAttempt.create({
        data: {
          examId: exam.id,
          studentId: sheet.matchedStudentId!,
          score: result.rawScore,
          percent: result.percent,
          passed: result.passed,
          status: "SUBMITTED",
          enteredAt: new Date(),
          enteredByFacultyId: auth.user.facultyId!,
          answers: {
            create: result.marked.map((m) => ({
              questionId: m.questionId,
              chosen: m.chosen,
              isCorrect: m.isCorrect,
            })),
          },
        },
      });

      // Update sheet with savedAttemptId
      await tx.omrSheet.update({
        where: { id: sheet.id },
        data: { savedAttemptId: attempt.id },
      });

      // Send notification (best-effort — doesn't fail the transaction if student missing)
      if (student) {
        await tx.notification.create({
          data: {
            userId: student.userId,
            type: "RESULT_RELEASED",
            payload: JSON.stringify({
              examTitle: exam.title,
              examId: exam.id,
              attemptId: attempt.id,
              score: result.rawScore,
              percent: result.percent,
              passed: result.passed,
            }),
          },
        });
      }

      saved.push(sheet.id);
    }

    // Mark upload as SAVED only if all sheets processed
    await tx.omrUpload.update({
      where: { id: upload.id },
      data: { status: "SAVED" },
    });
  });

  return NextResponse.json({ saved: saved.length, skipped });
}
