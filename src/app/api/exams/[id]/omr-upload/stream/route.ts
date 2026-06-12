import { NextRequest } from "next/server";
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

// SSE event shapes
type SseEvent =
  | { type: "sheet"; sheetId: string; matchStatus: string; detectedStudentNo: string | null; detectedName: string | null; processingError: string | null }
  | { type: "done"; uploadId: string; sheetCount: number }
  | { type: "error"; message: string };

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // ── Load exam with enrolled students ──────────────────────────────────────
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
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
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status === "DRAFT") {
    return jsonError("Exam must be PUBLISHED or CLOSED before scanning", 409);
  }

  // ── Parse multipart ───────────────────────────────────────────────────────
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const rawFiles = formData.getAll("files") as File[];
  if (rawFiles.length === 0) return jsonError("No files provided", 400);
  // Fix #5: enforce file count upper bound (max 100 sheets per batch)
  if (rawFiles.length > 100) return jsonError("Too many files (max 100 per batch)", 400);

  for (const f of rawFiles) {
    if (!ALLOWED_MIME.has(f.type)) return jsonError(`Unsupported file type: ${f.type}`, 415);
    if (f.size > MAX_FILE_BYTES) return jsonError(`File too large: ${f.name} (max 20 MB)`, 413);
  }

  // ── Create OmrUpload record immediately (status defaults to PROCESSING) ────
  const upload = await prisma.omrUpload.create({
    data: { examId: params.id, facultyId: auth.user.facultyId },
  });

  const enrolled = exam.class.enrollments.map((e) => ({
    id: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  // uploadDir is computed here for use in the stream; mkdir is called inside the stream (fix #2)
  const uploadDir = join(process.cwd(), "uploads", "omr", params.id);

  // ── Build SSE ReadableStream ───────────────────────────────────────────────
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      function emit(event: SseEvent) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }

      let sheetCount = 0;

      try {
        // Fix #2: mkdir inside stream so OmrUpload can be marked FAILED if it throws
        await mkdir(uploadDir, { recursive: true });

        for (const file of rawFiles) {
          const buf = Buffer.from(await file.arrayBuffer());
          const omrFile = { name: file.name || "upload.jpg", buffer: buf, mimeType: file.type };
          console.log(`[omr-stream] file received: ${omrFile.name} (${(buf.length / 1024).toFixed(0)} KB, ${omrFile.mimeType})`);

          // Fix #3 & #4: Save source file buffer once per file using forward-slash relative path
          const sourceFileId = randomUUID();
          const ext = extname(omrFile.name) || ".jpg";
          // Use forward slashes for DB storage (cross-platform safe, fix #4)
          const sourceRelPath = `uploads/omr/${params.id}/${sourceFileId}${ext}`;
          await writeFile(join(process.cwd(), sourceRelPath), buf);
          console.log(`[omr-stream] saved to ${sourceRelPath}`);

          // Call Python OMR service (one file at a time)
          let results;
          const t0 = Date.now();
          try {
            results = await callOmrService([omrFile]);
            console.log(`[omr-stream] OMR service OK — ${results.length} result(s) in ${Date.now() - t0}ms`);
          } catch (svcErr) {
            console.error(`[omr-stream] OMR service FAILED in ${Date.now() - t0}ms:`, svcErr);
            // Service down — create ERROR sheet for this file, reusing already-written sourceRelPath
            const sheetId = randomUUID();
            await prisma.omrSheet.create({
              data: {
                id: sheetId,
                uploadId: upload.id,
                imageStoragePath: sourceRelPath,
                matchStatus: "ERROR",
                rawAnswers: JSON.stringify({}),
                processingError: "OMR service unavailable",
              },
            });
            sheetCount++;
            emit({
              type: "sheet",
              sheetId,
              matchStatus: "ERROR",
              detectedStudentNo: null,
              detectedName: null,
              processingError: "OMR service unavailable",
            });
            continue;
          }

          // One result per detected sheet (PDF/ZIP may produce multiple).
          // PDF uploads get a per-page JPEG written from page_img_b64; JPEG/PNG/ZIP reuse sourceRelPath.
          for (const result of results) {
            const sheetId = randomUUID();

            // For PDF uploads the Python service returns a base64 JPEG of each rendered page.
            // Write it as a .jpg so the UI can display it in an <img> tag.
            // For JPEG/PNG/ZIP uploads page_img_b64 is null — reuse the source file path.
            let sheetRelPath: string;
            if (result.page_img_b64) {
              const pageId = randomUUID();
              sheetRelPath = `uploads/omr/${params.id}/${pageId}.jpg`;
              await writeFile(
                join(process.cwd(), sheetRelPath),
                Buffer.from(result.page_img_b64, "base64"),
              );
            } else {
              sheetRelPath = sourceRelPath;
            }

            const matchResult = matchStudents(result.detected_student_no, enrolled);
            let matchStatus: string = matchResult.matchStatus;

            console.log(
              `[omr-stream] sheet result — ` +
              `detected_student_no=${result.detected_student_no ?? "null"} ` +
              `detected_name=${result.detected_name ?? "null"} ` +
              `ocr_confidence=${result.ocr_confidence?.toFixed(3) ?? "null"} ` +
              `matchStatus=${matchStatus} ` +
              `matchedStudentId=${matchResult.matchedStudentId ?? "null"}` +
              (result.processing_error ? ` processingError="${result.processing_error}"` : "")
            );

            // Duplicate detection
            if (matchResult.matchedStudentId && matchStatus === "MATCHED") {
              const existing = await prisma.examAttempt.findUnique({
                where: {
                  examId_studentId: { examId: params.id, studentId: matchResult.matchedStudentId },
                },
                select: { status: true },
              });
              if (existing?.status === "SUBMITTED") {
                matchStatus = "DUPLICATE";
                console.log(`[omr-stream] duplicate — studentId=${matchResult.matchedStudentId} already has SUBMITTED attempt`);
              }
            }

            if (result.processing_error) matchStatus = "ERROR";

            await prisma.omrSheet.create({
              data: {
                id: sheetId,
                uploadId: upload.id,
                imageStoragePath: sheetRelPath,
                detectedStudentNo: result.detected_student_no ?? undefined,
                detectedName: result.detected_name ?? undefined,
                ocrConfidence: result.ocr_confidence,
                matchedStudentId: matchResult.matchedStudentId ?? undefined,
                matchStatus,
                // Fix #7: null-safe JSON.stringify
                rawAnswers: JSON.stringify(result.answers ?? {}),
                // Fix #1: null-safe bubble_issues check
                bubbleIssues:
                  (result.bubble_issues ?? []).length > 0
                    ? JSON.stringify(result.bubble_issues)
                    : undefined,
                processingError: result.processing_error ?? undefined,
              },
            });

            console.log(`[omr-stream] persisted OmrSheet id=${sheetId} matchStatus=${matchStatus}`);
            sheetCount++;
            emit({
              type: "sheet",
              sheetId,
              matchStatus,
              detectedStudentNo: result.detected_student_no,
              detectedName: result.detected_name,
              processingError: result.processing_error,
            });
            console.log(`[omr-stream] emitted sheet event sheetId=${sheetId}`);
          }
        }

        // Mark upload as READY
        await prisma.omrUpload.update({
          where: { id: upload.id },
          data: { status: "READY" },
        });

        console.log(`[omr-stream] upload READY — uploadId=${upload.id} sheetCount=${sheetCount}`);
        emit({ type: "done", uploadId: upload.id, sheetCount });
      } catch (err) {
        console.error(`[omr-stream] upload FAILED — uploadId=${upload.id}:`, err);
        // Fix #6: clean up orphaned OmrSheet rows before marking upload FAILED
        await prisma.omrSheet.deleteMany({ where: { uploadId: upload.id } }).catch(() => {});
        await prisma.omrUpload.update({
          where: { id: upload.id },
          data: { status: "FAILED" },
        }).catch(() => {/* ignore secondary error */});
        emit({ type: "error", message: String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no", // Disable nginx buffering if behind proxy
    },
  });
}
