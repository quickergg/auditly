import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { callOmrService } from "@/lib/omr-client";
import { matchStudents } from "@/lib/roster-match";

export const runtime = "nodejs";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
]);
const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // Load exam + ownership check
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: {
      class: {
        include: {
          enrollments: {
            include: {
              student: { select: { id: true, studentNumber: true, firstName: true, lastName: true } },
            },
          },
        },
      },
    },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status === "DRAFT") {
    return jsonError("Exam must be PUBLISHED or CLOSED before scanning", 409);
  }

  // Parse multipart form
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const rawFiles = formData.getAll("files") as File[];
  if (rawFiles.length === 0) return jsonError("No files provided", 400);

  for (const f of rawFiles) {
    if (!ALLOWED_MIME.has(f.type)) {
      return jsonError(`Unsupported file type: ${f.type}`, 415);
    }
    if (f.size > MAX_FILE_BYTES) {
      return jsonError(`File too large: ${f.name} (max 20 MB per file)`, 413);
    }
  }

  // Create staging upload record (status defaults to "PROCESSING")
  const upload = await prisma.omrUpload.create({
    data: {
      examId: params.id,
      facultyId: auth.user.facultyId,
    },
  });

  const enrolled = exam.class.enrollments.map((e) => ({
    id: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  const uploadDir = join(process.cwd(), "uploads", "omr", params.id);
  await mkdir(uploadDir, { recursive: true });

  const sheetDataList: Parameters<typeof prisma.omrSheet.create>[0]["data"][] = [];

  try {
    // Process each file sequentially to pair results with source file
    for (const file of rawFiles) {
      const buf = Buffer.from(await file.arrayBuffer());
      const omrFile = {
        name: file.name || "upload.jpg",
        buffer: buf,
        mimeType: file.type,
      };

      let results;
      try {
        results = await callOmrService([omrFile]);
      } catch {
        // OMR service down: create one ERROR sheet per uploaded file
        const sheetId = randomUUID();
        const ext = extname(omrFile.name) || ".jpg";
        const relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
        await writeFile(join(process.cwd(), relPath), buf);
        sheetDataList.push({
          id: sheetId,
          uploadId: upload.id,
          imageStoragePath: relPath,
          matchStatus: "ERROR",
          rawAnswers: JSON.stringify({}),
          processingError: "OMR service unavailable",
        });
        continue;
      }

      for (const result of results) {
        const sheetId = randomUUID();
        let relPath: string;
        if (result.page_img_b64) {
          relPath = join("uploads", "omr", params.id, `${sheetId}.jpg`);
          await writeFile(
            join(process.cwd(), relPath),
            Buffer.from(result.page_img_b64, "base64"),
          );
        } else {
          const ext = extname(omrFile.name) || ".jpg";
          relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
          await writeFile(join(process.cwd(), relPath), buf);
        }

        // Roster matching
        const matchResult = matchStudents(result.detected_student_no, enrolled);
        let matchStatus: string = matchResult.matchStatus;

        // Duplicate detection
        if (matchResult.matchedStudentId && matchStatus === "MATCHED") {
          const existing = await prisma.examAttempt.findUnique({
            where: {
              examId_studentId: {
                examId: params.id,
                studentId: matchResult.matchedStudentId,
              },
            },
            select: { status: true },
          });
          if (existing?.status === "SUBMITTED") {
            matchStatus = "DUPLICATE";
          }
        }

        // Error from Python pipeline
        if (result.processing_error) {
          matchStatus = "ERROR";
        }

        sheetDataList.push({
          id: sheetId,
          uploadId: upload.id,
          imageStoragePath: relPath,
          detectedStudentNo: result.detected_student_no ?? undefined,
          detectedName: result.detected_name ?? undefined,
          ocrConfidence: result.ocr_confidence,
          matchedStudentId: matchResult.matchedStudentId ?? undefined,
          matchStatus,
          rawAnswers: JSON.stringify(result.answers),
          bubbleIssues:
            result.bubble_issues.length > 0
              ? JSON.stringify(result.bubble_issues)
              : undefined,
          processingError: result.processing_error ?? undefined,
        });
      }
    }

    // Persist all sheets + mark upload READY in one transaction
    await prisma.$transaction([
      ...sheetDataList.map((data) => prisma.omrSheet.create({ data })),
      prisma.omrUpload.update({
        where: { id: upload.id },
        data: { status: "READY" },
      }),
    ]);
  } catch (e) {
    await prisma.omrUpload.update({
      where: { id: upload.id },
      data: { status: "FAILED" },
    });
    throw e;
  }

  return NextResponse.json({ uploadId: upload.id }, { status: 201 });
}
