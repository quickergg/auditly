import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { callOmrService } from "@/lib/omr-client";

export const runtime = "nodejs";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png"]);
const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string; studentId: string } }
) {
  // 1. Auth
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // 2. Extract params
  const { id: examId, studentId } = params;

  // 3. Load exam
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      class: {
        include: {
          enrollments: true,
        },
      },
    },
  });

  // 4. 404 if exam not found
  if (!exam) return jsonError("Exam not found", 404);

  // 5. 403 if wrong faculty
  if (exam.class.facultyId !== auth.user.facultyId)
    return jsonError("Forbidden", 403);

  // 6. 403 if student not enrolled
  if (!exam.class.enrollments.some((e) => e.studentId === studentId))
    return jsonError("Student not enrolled in this exam's class", 403);

  // 7. Parse form data
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const file = formData.get("file") as File | null;

  // 8. 400 if no file
  if (!file) return jsonError("No file provided", 400);

  // 9. 400 if unsupported MIME type
  if (!ALLOWED_MIME.has(file.type))
    return jsonError(`Unsupported file type: ${file.type}`, 400);

  // 10. 400 if file too large
  if (file.size > MAX_FILE_BYTES)
    return jsonError("File too large (max 20 MB)", 400);

  // 11. Call OMR service
  let results;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    results = await callOmrService([
      { name: file.name || "upload.jpg", buffer: buf, mimeType: file.type },
    ]);
  } catch {
    return NextResponse.json(
      { error: "OMR service unavailable" },
      { status: 503 }
    );
  }

  // 12. Take results[0]
  const result = results[0];

  // Build rawAnswers: OmrSheetResult.answers is already Record<string, string | null>
  // Fall back to empty object if null/undefined (matches stream route pattern: result.answers ?? {})
  const rawAnswers: Record<string, string | null> = result.answers ?? {};

  return NextResponse.json(
    {
      rawAnswers,
      bubbleIssues: result.bubble_issues ?? [],
      processingError: result.processing_error ?? null,
    },
    { status: 200 }
  );
}
