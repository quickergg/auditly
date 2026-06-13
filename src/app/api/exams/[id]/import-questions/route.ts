import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { parseText, parseCsv, type ParseResult } from "@/lib/import-questions-parser";
import { PDFParse } from "pdf-parse";

export const runtime = "nodejs";

const ALLOWED_MIME = new Set([
  "text/csv",
  "application/csv",
  "text/plain",          // some browsers send CSV as text/plain
  "application/pdf",
  "application/x-pdf",
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_PDF_TEXT_LENGTH = 20;

function determineStatus(result: ParseResult): "success" | "partial_success" | "empty_result" {
  if (result.questions.length === 0) return "empty_result";
  if (result.warnings.some((w) => w.severity === "critical")) return "partial_success";
  return "success";
}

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
  if (exam.status !== "DRAFT") return jsonError("Cannot import questions after publish", 409);

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const file = formData.get("file") as File | null;
  if (!file) return jsonError("No file provided", 400);

  if (file.size > MAX_FILE_BYTES) return jsonError("File exceeds 5 MB limit.", 413);
  if (file.size === 0) return jsonError("File is empty.", 400);

  const mime = file.type.toLowerCase().split(";")[0].trim();
  if (!ALLOWED_MIME.has(mime)) {
    return jsonError("Only PDF and CSV files are supported.", 415);
  }

  const isPdf = mime === "application/pdf" || mime === "application/x-pdf";

  let result: ParseResult;

  if (isPdf) {
    const buffer = Buffer.from(await file.arrayBuffer());
    let pdfText: string;
    try {
      const parser = new PDFParse({ data: buffer });
      const data = await parser.getText();
      pdfText = data.text;
      await parser.destroy();
    } catch {
      return jsonError("Could not read the PDF. The file may be corrupted.", 422);
    }

    if (pdfText.trim().length < MIN_PDF_TEXT_LENGTH) {
      return jsonError(
        "This PDF appears to be scanned. Please use a digitally-created PDF or CSV.",
        422
      );
    }
    result = parseText(pdfText);
  } else {
    // CSV / text/plain
    const text = await file.text();
    result = parseCsv(text);
  }

  return NextResponse.json({
    status: determineStatus(result),
    questions: result.questions,
    warnings: result.warnings,
  });
}
