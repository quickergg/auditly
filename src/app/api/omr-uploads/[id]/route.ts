import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const upload = await prisma.omrUpload.findUnique({
    where: { id: params.id },
    include: {
      sheets: {
        orderBy: { id: "asc" },
      },
    },
  });

  if (!upload) return jsonError("Upload not found", 404);
  if (upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  // Enrich sheets with matched student name (if matched)
  const matchedIds = upload.sheets
    .map((s) => s.matchedStudentId)
    .filter((id): id is string => id !== null);

  const students =
    matchedIds.length > 0
      ? await prisma.studentProfile.findMany({
          where: { id: { in: matchedIds } },
          select: { id: true, studentNumber: true, firstName: true, lastName: true },
        })
      : [];

  const studentMap = new Map(students.map((s) => [s.id, s]));

  const sheets = upload.sheets.map((s) => {
    const student = s.matchedStudentId ? studentMap.get(s.matchedStudentId) : null;
    return {
      id: s.id,
      matchStatus: s.matchStatus,
      detectedStudentNo: s.detectedStudentNo,
      detectedName: s.detectedName,
      ocrConfidence: s.ocrConfidence,
      matchedStudentId: s.matchedStudentId,
      matchedStudentNumber: student?.studentNumber ?? null,
      matchedStudentName: student
        ? `${student.lastName}, ${student.firstName}`
        : null,
      rawAnswers: JSON.parse(s.rawAnswers) as Record<string, string | null>,
      bubbleIssues: s.bubbleIssues
        ? (JSON.parse(s.bubbleIssues) as unknown[])
        : [],
      savedAttemptId: s.savedAttemptId,
      processingError: s.processingError,
    };
  });

  return NextResponse.json({
    upload: {
      id: upload.id,
      examId: upload.examId,
      status: upload.status,
      createdAt: upload.createdAt,
      sheets,
    },
  });
}
