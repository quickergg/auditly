/**
 * POST /api/exams/[id]/omr-debug
 *
 * Diagnostic endpoint: forwards a single uploaded image to the Python
 * OMR service's /debug endpoint and returns the full stage-by-stage report.
 *
 * Auth: FACULTY + exam ownership required.
 * Use: curl -F files=@scan.jpg /api/exams/<id>/omr-debug | jq
 */
import { NextRequest, NextResponse } from "next/server";
import { requireRole, jsonError } from "@/lib/rbac";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // ── Ownership check ───────────────────────────────────────────────────────
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    select: { id: true, class: { select: { facultyId: true } } },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  // ── Parse form data ───────────────────────────────────────────────────────
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const files = formData.getAll("files") as File[];
  if (files.length === 0) return jsonError("No files provided", 400);

  // ── Forward to Python /debug endpoint ────────────────────────────────────
  const baseUrl = process.env.OMR_SERVICE_URL ?? "http://localhost:8001";
  const timeoutMs = Number(process.env.OMR_TIMEOUT_MS ?? 30_000);

  // Re-build a FormData with just the first file (debug only processes one)
  const proxyForm = new FormData();
  const firstFile = files[0];
  const buf = Buffer.from(await firstFile.arrayBuffer());
  proxyForm.append(
    "files",
    new Blob([buf], { type: firstFile.type }),
    firstFile.name,
  );

  try {
    const res = await fetch(`${baseUrl}/debug`, {
      method: "POST",
      body: proxyForm,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return jsonError(`OMR service error: HTTP ${res.status} — ${text}`, 502);
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err) {
    if ((err as Error).name === "TimeoutError") {
      return jsonError("OMR service timed out", 504);
    }
    return jsonError(`OMR service unavailable: ${String(err)}`, 503);
  }
}
