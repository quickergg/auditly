import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { callOmrService } from "@/lib/omr-client";
import { matchStudents } from "@/lib/roster-match";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // ── 1. Auth ───────────────────────────────────────────────────────────────
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // ── 2. Load sheet with ownership chain ────────────────────────────────────
  const sheet = await prisma.omrSheet.findUnique({
    where: { id: params.id },
    include: {
      upload: {
        include: {
          exam: {
            include: {
              class: { select: { facultyId: true } },
            },
          },
        },
      },
    },
  });

  // ── 3. 404 if not found ───────────────────────────────────────────────────
  if (!sheet) return jsonError("Sheet not found", 404);

  // ── 4. Ownership check ────────────────────────────────────────────────────
  if (sheet.upload.exam.class.facultyId !== auth.user.facultyId) {
    return jsonError("Forbidden", 403);
  }

  // ── 5. 409 if already confirmed ───────────────────────────────────────────
  if (sheet.savedAttemptId !== null) {
    return jsonError("Sheet already confirmed — cannot replace a saved attempt", 409);
  }

  // ── 6. Parse multipart form ───────────────────────────────────────────────
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const file = formData.get("file") as File | null;

  // ── 7. Validate file ──────────────────────────────────────────────────────
  if (!file) return jsonError("No file provided", 400);
  if (file.type !== "image/jpeg" && file.type !== "image/png") {
    return jsonError("Only image/jpeg and image/png are accepted", 400);
  }

  // ── 8. Validate size ──────────────────────────────────────────────────────
  if (file.size > 20 * 1024 * 1024) {
    return jsonError("File too large (max 20 MB)", 400);
  }

  // ── All security/validation done — proceed to processing ─────────────────

  const examId = sheet.upload.examId;
  const ext = file.type === "image/png" ? "png" : "jpg";
  const sheetRelPath = `uploads/omr/${examId}/${params.id}.${ext}`;

  const buf = Buffer.from(await file.arrayBuffer());

  // ── 9. Call OMR service ───────────────────────────────────────────────────
  let omrResult: Awaited<ReturnType<typeof callOmrService>>[0];
  try {
    const results = await callOmrService([
      { name: file.name || `upload.${ext}`, buffer: buf, mimeType: file.type },
    ]);
    omrResult = results[0];
  } catch {
    return NextResponse.json({ error: "OMR service unavailable" }, { status: 503 });
  }

  // ── 10. Save image to disk ────────────────────────────────────────────────
  try {
    await mkdir(join(process.cwd(), "uploads", "omr", examId), { recursive: true });
    await writeFile(join(process.cwd(), sheetRelPath), buf);
  } catch (err) {
    console.error("[reupload] failed to write image:", err);
    return NextResponse.json({ error: "Failed to save image" }, { status: 500 });
  }

  // ── 11. Student matching ──────────────────────────────────────────────────
  // Load enrolled students for this exam's class
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      class: {
        include: {
          enrollments: {
            include: {
              student: {
                select: { id: true, studentNumber: true, firstName: true, lastName: true },
              },
            },
          },
        },
      },
    },
  });

  const enrolled = (exam?.class.enrollments ?? []).map((e) => ({
    id: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  const matchResult = matchStudents(omrResult.detected_student_no, enrolled);
  let matchStatus: string = matchResult.matchStatus;

  // ── 12. Duplicate detection ───────────────────────────────────────────────
  if (matchResult.matchedStudentId && matchStatus === "MATCHED") {
    const existing = await prisma.examAttempt.findUnique({
      where: {
        examId_studentId: { examId, studentId: matchResult.matchedStudentId },
      },
      select: { status: true },
    });
    if (existing?.status === "SUBMITTED") {
      matchStatus = "DUPLICATE";
    }
  }

  // If OMR itself reported a processing error, override to ERROR
  if (omrResult.processing_error) {
    matchStatus = "ERROR";
  }

  // ── 13. Update DB ─────────────────────────────────────────────────────────
  let updatedSheet;
  try {
    updatedSheet = await prisma.omrSheet.update({
      where: { id: params.id },
      data: {
        imageStoragePath: sheetRelPath,
        rawAnswers: JSON.stringify(omrResult.answers ?? {}),
        bubbleIssues:
          (omrResult.bubble_issues ?? []).length > 0
            ? JSON.stringify(omrResult.bubble_issues)
            : null,
        matchStatus,
        processingError: omrResult.processing_error ?? null,
        detectedStudentNo: omrResult.detected_student_no ?? null,
        matchedStudentId: matchResult.matchedStudentId ?? null,
        ocrConfidence: omrResult.ocr_confidence ?? null,
      },
    });
  } catch (err) {
    console.error("[reupload] DB update failed:", err);
    return NextResponse.json({ error: "Database update failed" }, { status: 500 });
  }

  // ── 14. Return updated sheet ──────────────────────────────────────────────
  return NextResponse.json(updatedSheet);
}
