# Slice 8C: Upload UI + Progress Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Scan Upload" button to the exam roster page that opens a modal where faculty can drag-and-drop scanned answer sheets, watch real-time per-sheet progress chips stream in via SSE, and see a completion summary.

**Architecture:** A new `POST /api/exams/[id]/omr-upload/stream` endpoint returns a `ReadableStream` (Server-Sent Events) and processes uploaded files one at a time, emitting JSON events as each sheet completes. A client-only `OmrUploadModal` component reads the SSE stream and renders progress chips. The existing non-SSE `POST /api/exams/[id]/omr-upload` route from Slice 8B is unchanged and used only by integration tests. On completion, `RosterTable` receives the `uploadId` so Slice 8D can render the review table in the same page space.

**Tech Stack:** Next.js 14 App Router, Node.js `ReadableStream` (SSE), TypeScript strict, Tailwind utility classes only, `fetch` + `ReadableStream.getReader()` on the client. No new npm dependencies.

---

## Context: Codebase

- Project root: `K:\Capstone-Project\auditly-project`
- Roster page: `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx` — server component, passes data to `RosterTable`
- `RosterTable`: `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx` — `"use client"`, already has `examId`, `examStatus` props
- Auth: `requireRole(["FACULTY"])` from `@/lib/rbac` — `{ ok, user }` where `user.facultyId` is the check
- OMR client: `callOmrService(files: OmrFile[]): Promise<OmrSheetResult[]>` from `@/lib/omr-client`
- Roster matching: `matchStudents(ocrStudentNo, enrolled): RosterMatchResult` from `@/lib/roster-match`
- Prisma: `prisma.omrUpload`, `prisma.omrSheet`, `prisma.examAttempt` all available
- UI primitives: `Button` from `@/components/ui/Button` — variants: `primary | secondary | ghost | danger`, sizes: `sm | md`
- Tailwind custom classes: `.page-title`, `.body-text`, `.card-title`, `.animate-in`
- Existing modal pattern: `SubmitConfirmModal.tsx` — fixed inset overlay, `bg-black/40 backdrop-blur-[2px]`, `rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in`
- Existing toolbar pattern: `RosterTable.tsx` lines 125–143 — `flex items-center gap-2 flex-wrap`

---

## File Structure

```
src/app/api/exams/[id]/omr-upload/stream/route.ts
    — NEW: SSE POST endpoint. Processes files sequentially, streams events.
    — Does NOT modify the Slice 8B route at /api/exams/[id]/omr-upload/route.ts.

src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx
    — NEW: "use client". Full-screen modal with 3 phases:
      idle (file drop zone + file list), uploading (per-sheet progress chips), done (summary).
    — Reads SSE stream from the new route above.
    — Calls onComplete(uploadId) when done.

src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx
    — MODIFY: Add "Scan Upload" button to toolbar.
    — Add OmrUploadModal state (open/closed, completedUploadId).
    — After completion, show a banner for Slice 8D to hook into.
```

---

## Task 1: SSE Streaming API Route

**Files:**
- Create: `src/app/api/exams/[id]/omr-upload/stream/route.ts`

No TDD for this task — SSE streaming is hard to test with Vitest. Verify with TypeScript check only. Integration is tested end-to-end via the UI in Tasks 2–3.

- [ ] **Step 1: Create the route file**

Create `src/app/api/exams/[id]/omr-upload/stream/route.ts`:

```typescript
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

  const uploadDir = join(process.cwd(), "uploads", "omr", params.id);
  await mkdir(uploadDir, { recursive: true });

  // ── Build SSE ReadableStream ───────────────────────────────────────────────
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      function emit(event: SseEvent) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }

      let sheetCount = 0;

      try {
        for (const file of rawFiles) {
          const buf = Buffer.from(await file.arrayBuffer());
          const omrFile = { name: file.name || "upload.jpg", buffer: buf, mimeType: file.type };

          // Call Python OMR service (one file at a time)
          let results;
          try {
            results = await callOmrService([omrFile]);
          } catch {
            // Service down — create ERROR sheet for this file
            const sheetId = randomUUID();
            const ext = extname(omrFile.name) || ".jpg";
            const relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
            await writeFile(join(process.cwd(), relPath), buf);
            await prisma.omrSheet.create({
              data: {
                id: sheetId,
                uploadId: upload.id,
                imageStoragePath: relPath,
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

          // One result per detected sheet (PDF/ZIP may produce multiple)
          for (const result of results) {
            const sheetId = randomUUID();
            const ext = extname(omrFile.name) || ".jpg";
            const relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
            await writeFile(join(process.cwd(), relPath), buf);

            const matchResult = matchStudents(result.detected_student_no, enrolled);
            let matchStatus: string = matchResult.matchStatus;

            // Duplicate detection
            if (matchResult.matchedStudentId && matchStatus === "MATCHED") {
              const existing = await prisma.examAttempt.findUnique({
                where: {
                  examId_studentId: { examId: params.id, studentId: matchResult.matchedStudentId },
                },
                select: { status: true },
              });
              if (existing?.status === "SUBMITTED") matchStatus = "DUPLICATE";
            }

            if (result.processing_error) matchStatus = "ERROR";

            await prisma.omrSheet.create({
              data: {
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
              },
            });

            sheetCount++;
            emit({
              type: "sheet",
              sheetId,
              matchStatus,
              detectedStudentNo: result.detected_student_no,
              detectedName: result.detected_name,
              processingError: result.processing_error,
            });
          }
        }

        // Mark upload as READY
        await prisma.omrUpload.update({
          where: { id: upload.id },
          data: { status: "READY" },
        });

        emit({ type: "done", uploadId: upload.id, sheetCount });
      } catch (err) {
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
```

- [ ] **Step 2: TypeScript check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no errors in the new file. Ignore any pre-existing errors in other files.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/exams/[id]/omr-upload/stream/route.ts
git commit -m "feat(8c): SSE streaming POST /api/exams/[id]/omr-upload/stream"
```

---

## Task 2: OmrUploadModal Component

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx`

- [ ] **Step 1: Create the modal component**

Create `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx`:

```typescript
"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

// ── Types ─────────────────────────────────────────────────────────────────────

type Phase = "idle" | "uploading" | "done" | "error";

interface SheetSummary {
  sheetId: string;
  matchStatus: string; // "MATCHED" | "UNMATCHED" | "DUPLICATE" | "ERROR"
  detectedStudentNo: string | null;
  detectedName: string | null;
  processingError: string | null;
}

interface Props {
  examId: string;
  /** Modal is only useful when exam is not DRAFT */
  examStatus: "DRAFT" | "PUBLISHED" | "CLOSED";
  onComplete: (uploadId: string) => void;
  onClose: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
]);

const ALLOWED_EXT = ".jpg, .jpeg, .png, .pdf, .zip";

function matchStatusConfig(status: string) {
  switch (status) {
    case "MATCHED":
      return { bg: "bg-green-100", text: "text-green-800", icon: "✓" };
    case "UNMATCHED":
      return { bg: "bg-amber-100", text: "text-amber-800", icon: "⚠" };
    case "DUPLICATE":
      return { bg: "bg-purple-100", text: "text-purple-800", icon: "↩" };
    case "ERROR":
    default:
      return { bg: "bg-red-100", text: "text-red-800", icon: "✗" };
  }
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SheetChip({ sheet }: { sheet: SheetSummary }) {
  const cfg = matchStatusConfig(sheet.matchStatus);
  const label =
    sheet.detectedStudentNo ??
    sheet.detectedName ??
    (sheet.processingError ? "Pipeline error" : "Unknown");

  return (
    <div
      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium ${cfg.bg} ${cfg.text}`}
    >
      <span className="shrink-0">{cfg.icon}</span>
      <span className="truncate max-w-xs">{label}</span>
      <span className="shrink-0 opacity-60">{sheet.matchStatus}</span>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function OmrUploadModal({ examId, examStatus, onComplete, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [files, setFiles] = useState<File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [sheets, setSheets] = useState<SheetSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── File management ──────────────────────────────────────────────────────

  function addFiles(list: FileList | null) {
    if (!list) return;
    const valid = Array.from(list).filter((f) => ALLOWED_MIME.has(f.type));
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name + f.size));
      return [...prev, ...valid.filter((f) => !existing.has(f.name + f.size))];
    });
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  // ── Upload via SSE ────────────────────────────────────────────────────────

  async function handleUpload() {
    if (files.length === 0 || examStatus === "DRAFT") return;
    setPhase("uploading");
    setSheets([]);
    setErrorMsg(null);

    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));

    try {
      const res = await fetch(`/api/exams/${examId}/omr-upload/stream`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(text || `Upload failed: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      // Read SSE stream
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });

        // SSE events are delimited by \n\n
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";

        for (const part of parts) {
          const line = part
            .split("\n")
            .find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim()) as {
              type: string;
              sheetId?: string;
              matchStatus?: string;
              detectedStudentNo?: string | null;
              detectedName?: string | null;
              processingError?: string | null;
              uploadId?: string;
              sheetCount?: number;
              message?: string;
            };

            if (evt.type === "sheet") {
              setSheets((prev) => [
                ...prev,
                {
                  sheetId: evt.sheetId!,
                  matchStatus: evt.matchStatus!,
                  detectedStudentNo: evt.detectedStudentNo ?? null,
                  detectedName: evt.detectedName ?? null,
                  processingError: evt.processingError ?? null,
                },
              ]);
            } else if (evt.type === "done") {
              setPhase("done");
              onComplete(evt.uploadId!);
            } else if (evt.type === "error") {
              setErrorMsg(evt.message ?? "Unknown error");
              setPhase("error");
            }
          } catch {
            // Malformed event — skip
          }
        }
      }
    } catch (err) {
      setErrorMsg(String(err));
      setPhase("error");
    }
  }

  // ── Computed counts ───────────────────────────────────────────────────────

  const matchedCount = sheets.filter((s) => s.matchStatus === "MATCHED").length;
  const needsReviewCount = sheets.filter((s) =>
    ["UNMATCHED", "DUPLICATE"].includes(s.matchStatus)
  ).length;
  const errorCount = sheets.filter((s) => s.matchStatus === "ERROR").length;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && phase !== "uploading") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="omr-modal-title"
        className="w-full max-w-lg bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in flex flex-col max-h-[90vh]"
      >
        {/* ── Header ── */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h2 id="omr-modal-title" className="text-sm font-semibold text-slate-900">
              Scan Upload
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload scanned answer sheets — JPEG, PNG, PDF, or ZIP
            </p>
          </div>
          {phase !== "uploading" && (
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 transition-colors -mt-0.5 shrink-0"
              aria-label="Close"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* ── Body ── */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">

          {/* ── Phase: idle ── */}
          {phase === "idle" && (
            <>
              {examStatus === "DRAFT" && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Publish the exam first before uploading scan results.
                </p>
              )}

              {/* Drop zone */}
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragOver(false); addFiles(e.dataTransfer.files); }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? "border-indigo-400 bg-indigo-50"
                    : "border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-white"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.pdf,.zip"
                  className="hidden"
                  onChange={(e) => addFiles(e.target.files)}
                />
                <div className="flex flex-col items-center gap-2">
                  <svg
                    className="w-8 h-8 text-slate-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                    />
                  </svg>
                  <p className="text-sm font-medium text-slate-700">
                    {isDragOver ? "Drop files here" : "Drag files here or click to browse"}
                  </p>
                  <p className="text-xs text-slate-400">{ALLOWED_EXT} · max 20 MB per file</p>
                </div>
              </div>

              {/* File list */}
              {files.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    {files.length} file{files.length !== 1 ? "s" : ""} selected
                  </p>
                  <ul className="space-y-1 max-h-36 overflow-y-auto">
                    {files.map((f, i) => (
                      <li
                        key={i}
                        className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-3 py-1.5 border border-slate-200"
                      >
                        <span className="truncate text-slate-700 flex-1">{f.name}</span>
                        <span className="text-slate-400 ml-2 shrink-0">
                          {(f.size / 1024).toFixed(0)} KB
                        </span>
                        <button
                          onClick={() => removeFile(i)}
                          className="ml-2 text-slate-400 hover:text-red-500 shrink-0 transition-colors"
                          aria-label={`Remove ${f.name}`}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {/* ── Phase: uploading ── */}
          {phase === "uploading" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <svg
                  className="w-4 h-4 animate-spin text-indigo-500 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                  />
                </svg>
                <span>
                  Processing
                  {sheets.length > 0 ? ` — ${sheets.length} sheet${sheets.length !== 1 ? "s" : ""} so far` : "…"}
                </span>
              </div>

              {sheets.length > 0 && (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {sheets.map((s) => (
                    <SheetChip key={s.sheetId} sheet={s} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Phase: done ── */}
          {phase === "done" && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 bg-green-50 border border-green-200 rounded-xl">
                <span className="text-green-600 text-lg leading-none">✓</span>
                <div>
                  <p className="text-sm font-semibold text-green-900">Processing complete</p>
                  <p className="text-xs text-green-700 mt-0.5">
                    {sheets.length} sheet{sheets.length !== 1 ? "s" : ""} processed
                  </p>
                </div>
              </div>

              {/* Summary chips */}
              <div className="flex flex-wrap gap-2">
                {matchedCount > 0 && (
                  <span className="text-xs px-3 py-1 rounded-full bg-green-100 text-green-800 font-medium">
                    ✓ {matchedCount} matched
                  </span>
                )}
                {needsReviewCount > 0 && (
                  <span className="text-xs px-3 py-1 rounded-full bg-amber-100 text-amber-800 font-medium">
                    ⚠ {needsReviewCount} need review
                  </span>
                )}
                {errorCount > 0 && (
                  <span className="text-xs px-3 py-1 rounded-full bg-red-100 text-red-800 font-medium">
                    ✗ {errorCount} error{errorCount !== 1 ? "s" : ""}
                  </span>
                )}
              </div>

              {/* Sheet list */}
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {sheets.map((s) => (
                  <SheetChip key={s.sheetId} sheet={s} />
                ))}
              </div>

              <p className="text-xs text-slate-500">
                Click <strong>Review Results</strong> to assign students, fix answers, and save scores.
              </p>
            </div>
          )}

          {/* ── Phase: error ── */}
          {phase === "error" && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-2">
              <p className="text-sm font-semibold text-red-900">Upload failed</p>
              <p className="text-xs text-red-700 break-words">{errorMsg}</p>
              <button
                onClick={() => { setPhase("idle"); setErrorMsg(null); setSheets([]); }}
                className="text-xs text-red-700 underline hover:no-underline"
              >
                Try again
              </button>
            </div>
          )}

        </div>

        {/* ── Footer ── */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
          {phase === "idle" && (
            <>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                onClick={handleUpload}
                disabled={files.length === 0 || examStatus === "DRAFT"}
              >
                Upload &amp; Process
              </Button>
            </>
          )}
          {phase === "uploading" && (
            <Button variant="ghost" disabled>
              Processing…
            </Button>
          )}
          {phase === "done" && (
            <>
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
              <Button onClick={onClose}>
                Review Results →
              </Button>
            </>
          )}
          {phase === "error" && (
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no errors in the new file.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx"
git commit -m "feat(8c): OmrUploadModal with drag-drop, SSE progress chips, and completion summary"
```

---

## Task 3: Wire OmrUploadModal into RosterTable

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`

Add a "Scan Upload" button to the existing toolbar (next to the search input). Add modal state. After completion, show a dismissible banner above the roster list so Slice 8D has a mounting point for the review table.

- [ ] **Step 1: Read the current RosterTable**

Read the file at `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx` to understand the current state before editing.

The key areas to modify:
1. **Import**: Add `OmrUploadModal` import at the top
2. **State**: Add `showOmrModal`, `completedUploadId`, `omrBannerDismissed` state variables
3. **Toolbar** (around line 125): Add "Scan Upload" button to the flex toolbar row
4. **Before the roster list** (around line 146): Add the completion banner
5. **At the bottom** (before final closing tags): Render `OmrUploadModal` conditionally

- [ ] **Step 2: Apply the changes**

In `RosterTable.tsx`, make these targeted edits:

**Add import at the top** (after the existing imports):
```typescript
import { OmrUploadModal } from "./OmrUploadModal";
```

**Add state variables** (after the existing `localResults` state, around line 49):
```typescript
  const [showOmrModal, setShowOmrModal] = useState(false);
  const [completedUploadId, setCompletedUploadId] = useState<string | null>(null);
  const [omrBannerDismissed, setOmrBannerDismissed] = useState(false);
```

**Replace the toolbar div** (find the `<div className="flex items-center gap-2 flex-wrap">` around line 125 and replace with):
```typescript
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or student #…"
          className="flex-1 min-w-0 text-sm border border-slate-300 rounded-md px-3 py-1.5 outline-none focus:ring-2 focus:ring-slate-400 focus:border-transparent"
        />
        <button
          onClick={() => setUnscoredOnly((v) => !v)}
          className={`text-xs px-3 py-1.5 rounded-md border font-medium transition-colors ${
            unscoredOnly
              ? "bg-amber-100 border-amber-300 text-amber-800"
              : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          Unscored only
        </button>
        {examStatus !== "DRAFT" && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowOmrModal(true)}
          >
            Scan Upload
          </Button>
        )}
      </div>
```

**Add the completion banner** (immediately before the `<div className="rounded-lg border border-slate-200 ...">` roster list div, around line 146):
```typescript
      {/* OMR upload completion banner — Slice 8D mounts the review table here */}
      {completedUploadId && !omrBannerDismissed && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-indigo-50 border border-indigo-200 rounded-lg text-sm">
          <div className="flex items-center gap-2">
            <span className="text-indigo-600">✓</span>
            <span className="text-indigo-900 font-medium">Scan upload complete</span>
            <span className="text-indigo-600 text-xs">
              — open <strong>Review Results</strong> to assign students and save scores
            </span>
          </div>
          <button
            onClick={() => setOmrBannerDismissed(true)}
            className="text-indigo-400 hover:text-indigo-600 transition-colors shrink-0"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}
```

**Render the modal** (immediately before the closing `</div>` of the component's outermost `<div className="space-y-3">`):
```typescript
      {showOmrModal && (
        <OmrUploadModal
          examId={examId}
          examStatus={examStatus}
          onComplete={(uploadId) => {
            setCompletedUploadId(uploadId);
            setOmrBannerDismissed(false);
          }}
          onClose={() => setShowOmrModal(false)}
        />
      )}
```

- [ ] **Step 3: TypeScript check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no errors. If you see "Property 'showOmrModal' does not exist" — you forgot to add the state. If you see "Cannot find module './OmrUploadModal'" — check the import path.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx"
git commit -m "feat(8c): add Scan Upload button and completion banner to RosterTable"
```

---

## Task 4: Build Verification

**Files:**
- No new files.

- [ ] **Step 1: Type-check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no TypeScript errors.

Common issues and fixes:
- `'phase' is of type 'unknown'` → check that the `Phase` type union covers all switch arms
- `Property 'body' does not exist on type 'Response'` → this is a TypeScript lib version issue; add `!` to `res.body!` since we guard `!res.body` above
- `'files' implicitly has type 'any[]'` → ensure `File[]` type annotation is on the `useState` call

- [ ] **Step 2: Build**

```bash
npx next build
```

Expected: exits with code 0. The roster page and new routes should compile without errors.

If you see errors like `Module not found: Can't resolve './OmrUploadModal'` — check that the file is in the correct directory (`roster/OmrUploadModal.tsx`, same folder as `RosterTable.tsx`).

- [ ] **Step 3: Run existing tests to confirm no regressions**

```bash
npx vitest run
```

Expected: all 60 existing tests pass (Slice 8C adds no new tests — client components and SSE endpoints are verified by build + manual smoke test).

- [ ] **Step 4: Commit**

```bash
git commit -m "chore(8c): build, type-check, and regression tests verified" --allow-empty
```

---

## Slice 8C Complete

At this point:
- Faculty can click **Scan Upload** on any non-DRAFT exam's roster page
- A modal opens with a drag-and-drop drop zone (JPEG, PNG, PDF, ZIP; max 20 MB)
- On upload: real-time SSE stream shows per-sheet chips (✓ MATCHED / ⚠ UNMATCHED / ↩ DUPLICATE / ✗ ERROR)
- On completion: summary counts shown (N matched, M need review, K errors), modal closes
- A dismissible banner appears on the roster page confirming the upload
- The `completedUploadId` is available in `RosterTable` state for Slice 8D to consume

Next plan: `docs/superpowers/plans/2026-05-27-slice8d-review-ui-confirm.md`
