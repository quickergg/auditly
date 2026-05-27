import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { patchOmrSheetSchema } from "@/lib/validation/omr";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // Load sheet + verify ownership via upload
  const sheet = await prisma.omrSheet.findUnique({
    where: { id: params.id },
    include: {
      upload: { select: { facultyId: true, examId: true } },
    },
  });
  if (!sheet) return jsonError("Sheet not found", 404);
  if (sheet.upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = patchOmrSheetSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  const updates: Record<string, unknown> = {};

  if (parsed.data.matchedStudentId !== undefined) {
    const newStudentId = parsed.data.matchedStudentId;

    if (newStudentId === null) {
      // Faculty cleared the assignment
      updates.matchedStudentId = null;
      updates.matchStatus = "UNMATCHED";
    } else {
      // Verify student is enrolled in the exam's class
      const exam = await prisma.exam.findUnique({
        where: { id: sheet.upload.examId },
        select: { classId: true },
      });
      const enrollment = exam
        ? await prisma.classEnrollment.findUnique({
            where: { classId_studentId: { classId: exam.classId, studentId: newStudentId } },
          })
        : null;
      if (!enrollment) return jsonError("Student not enrolled in this class", 409);

      // Check for DUPLICATE
      const existingAttempt = await prisma.examAttempt.findUnique({
        where: {
          examId_studentId: {
            examId: sheet.upload.examId,
            studentId: newStudentId,
          },
        },
        select: { status: true },
      });

      updates.matchedStudentId = newStudentId;
      updates.matchStatus =
        existingAttempt?.status === "SUBMITTED" ? "DUPLICATE" : "MATCHED";
    }
  }

  if (parsed.data.rawAnswers !== undefined) {
    // Merge new answers into existing (only overwrite provided keys)
    const existing = JSON.parse(sheet.rawAnswers) as Record<string, string | null>;
    const merged = { ...existing, ...parsed.data.rawAnswers };
    updates.rawAnswers = JSON.stringify(merged);
  }

  const updated = await prisma.omrSheet.update({
    where: { id: params.id },
    data: updates,
  });

  return NextResponse.json({ sheet: { id: updated.id, matchStatus: updated.matchStatus } });
}
