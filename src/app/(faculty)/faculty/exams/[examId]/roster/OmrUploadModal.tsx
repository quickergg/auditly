"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { clsx } from "clsx";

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

/**
 * Map structured error codes from the Python pipeline to short human-readable labels.
 * The full code is shown in a tooltip / expandable detail.
 */
function humanizeError(code: string): string {
  if (code.startsWith("low_ocr_confidence:")) {
    const val = code.split(":")[1]?.trim() ?? "";
    return `OCR confidence too low${val ? ` (${val})` : ""}`;
  }
  if (code.startsWith("page_not_detected")) return "Cannot locate the answer sheet — place it on a contrasting background, fully in frame, with no glare.";
  if (code.startsWith("no_fiducials"))  return "Corner markers not detected";
  if (code.startsWith("grid_detection_failed")) return "Couldn't locate the answer grid — re-scan flatter and fully in frame";
  if (code.startsWith("confidence_gate")) return "Scan quality too poor — place the sheet flat and retake the photo";
  if (code.startsWith("decode_failed")) return "Image unreadable";
  if (code.startsWith("validation_failed:")) {
    const detail = code.replace("validation_failed:", "").trim();
    if (detail.startsWith("resolution_too_low")) return "Image resolution too low";
    if (detail.startsWith("aspect_ratio_mismatch")) return "Wrong page size / orientation";
    if (detail.startsWith("dpi_too_low")) return "Image DPI too low";
    return `Validation failed`;
  }
  if (code.startsWith("pipeline_error:")) return "Pipeline exception";
  if (code === "OMR service unavailable") return "OMR service offline";
  return code; // show unknown codes verbatim
}

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
]);

const ALLOWED_EXT = ".jpg, .jpeg, .png, .pdf, .zip";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

function matchStatusConfig(status: string): {
  bg: string; text: string; icon: string; label: string;
} {
  switch (status) {
    case "MATCHED":
      return { bg: "bg-emerald-100 dark:bg-emerald-900/25", text: "text-emerald-800 dark:text-emerald-300", icon: "✓", label: "Verified" };
    case "UNMATCHED":
      return { bg: "bg-amber-50 dark:bg-amber-900/20", text: "text-amber-900 dark:text-amber-400", icon: "⚑", label: "Unmatched" };
    case "DUPLICATE":
      return { bg: "bg-purple-100 dark:bg-purple-900/25", text: "text-purple-800 dark:text-purple-300", icon: "↩", label: "Duplicate" };
    case "ERROR":
    default:
      return { bg: "bg-amber-100 dark:bg-amber-900/20", text: "text-amber-900 dark:text-amber-400", icon: "⚠", label: "Requires Attention" };
  }
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SheetChip({ sheet }: { sheet: SheetSummary }) {
  const cfg = matchStatusConfig(sheet.matchStatus);

  // Prefer the detected ID/name; fall back to a human-readable error code.
  const primaryLabel =
    sheet.detectedStudentNo ??
    sheet.detectedName ??
    (sheet.processingError
      ? humanizeError(sheet.processingError)
      : "Unknown sheet");

  // Show the raw error code as a secondary label so nothing is hidden.
  const errorDetail =
    !sheet.detectedStudentNo && !sheet.detectedName && sheet.processingError
      ? sheet.processingError
      : null;

  return (
    <div
      className={`flex flex-col gap-0.5 px-3 py-1.5 rounded-lg text-xs font-medium ${cfg.bg} ${cfg.text}`}
      title={errorDetail ?? undefined}
    >
      <div className="flex items-center gap-2">
        <span className="shrink-0">{cfg.icon}</span>
        <span className="truncate max-w-xs">{primaryLabel}</span>
        <span className="shrink-0 opacity-60">{cfg.label}</span>
      </div>
      {errorDetail && (
        <div className="text-[10px] opacity-70 truncate pl-5 font-mono">
          {errorDetail}
        </div>
      )}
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
  const [rejectedCount, setRejectedCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  // Progress tracking
  const uploadStartRef = useRef<number>(0);
  const [nowMs, setNowMs] = useState(0);

  // ── Auto-focus on open ───────────────────────────────────────────────────

  useEffect(() => {
    dropZoneRef.current?.focus();
  }, []);

  // ── Escape key handler ───────────────────────────────────────────────────

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && phase !== "uploading") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [phase, onClose]);

  // ── Progress timer ───────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== "uploading") return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [phase]);

  // ── File management ──────────────────────────────────────────────────────

  function addFiles(list: FileList | null) {
    if (!list) return;
    const all = Array.from(list);
    const valid = all.filter(
      (f) => ALLOWED_MIME.has(f.type) && f.size <= MAX_FILE_BYTES
    );
    const rejected = all.length - valid.length;
    if (rejected > 0) setRejectedCount((prev) => prev + rejected);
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
    uploadStartRef.current = Date.now();
    setNowMs(Date.now());
    setPhase("uploading");
    setSheets([]);
    setErrorMsg(null);
    setRejectedCount(0);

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
      let streamCompletedNormally = false;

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
              streamCompletedNormally = true;
              setPhase("done");
              onComplete(evt.uploadId!);
            } else if (evt.type === "error") {
              streamCompletedNormally = true;
              setErrorMsg(evt.message ?? "Unknown error");
              setPhase("error");
            }
          } catch {
            // Malformed event — skip
          }
        }
      }

      // If we exited the stream without receiving a done/error event, transition to error
      if (!streamCompletedNormally) {
        setErrorMsg("Connection lost — the upload may have partially completed. Check the roster for any saved results.");
        setPhase("error");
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
        className="w-full max-w-lg bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in flex flex-col max-h-[90vh]"
      >
        {/* ── Header ── */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-zinc-700 flex items-start justify-between gap-4">
          <div>
            <h2 id="omr-modal-title" className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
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
                  Activate the exam first before uploading scan results.
                </p>
              )}

              {/* Drop zone */}
              <div
                ref={dropZoneRef}
                tabIndex={0}
                role="button"
                aria-label="Upload files — click or drag and drop"
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragOver(false); addFiles(e.dataTransfer.files); }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? "border-brand-400 bg-brand-50"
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

              {rejectedCount > 0 && (
                <p className="text-xs text-red-600">
                  {rejectedCount} file{rejectedCount !== 1 ? "s" : ""} skipped — unsupported type or exceeds 20 MB.
                </p>
              )}

              {/* File list */}
              {files.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    {files.length} file{files.length !== 1 ? "s" : ""} selected
                  </p>
                  <ul className="space-y-1 max-h-36 overflow-y-auto">
                    {files.map((f, i) => (
                      <li
                        key={f.name + f.size}
                        className="flex items-center justify-between text-xs bg-slate-50 dark:bg-zinc-700 rounded-lg px-3 py-1.5 border border-slate-200 dark:border-zinc-600"
                      >
                        <span className="truncate text-slate-700 dark:text-zinc-300 flex-1">{f.name}</span>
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
          {phase === "uploading" && (() => {
            const estimatedTotal = Math.max(files.length, sheets.length, 1);
            const processed      = sheets.length;
            const remaining      = Math.max(estimatedTotal - processed, 0);
            const progressPct    = Math.min((processed / estimatedTotal) * 100, 93);
            const elapsedSec     = uploadStartRef.current > 0
              ? Math.max((nowMs - uploadStartRef.current) / 1000, 0.5)
              : 0.5;
            const rate           = elapsedSec > 1 && processed > 1 ? processed / elapsedSec : 0;
            const etaSec         = rate > 0 && remaining > 0 ? Math.ceil(remaining / rate) : null;

            const matchedSoFar  = sheets.filter((s) => s.matchStatus === "MATCHED").length;
            const reviewSoFar   = sheets.filter((s) => ["UNMATCHED", "DUPLICATE"].includes(s.matchStatus)).length;
            const errorsSoFar   = sheets.filter((s) => s.matchStatus === "ERROR").length;

            return (
              <div className="space-y-4">
                {/* Title row */}
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 animate-spin text-brand-500 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  <span className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
                    Processing OMR Sheets
                  </span>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="text-xs text-slate-500 dark:text-zinc-400">Analyzing uploaded files…</span>
                    <span className="text-xs tabular-nums font-semibold text-slate-700 dark:text-zinc-200">
                      {Math.round(progressPct)}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-zinc-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-500 rounded-full transition-all duration-500 ease-out"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Stats grid */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  {([
                    { value: files.length, label: "Uploaded" },
                    { value: processed,    label: "Processed", highlight: true },
                    { value: remaining,    label: "Remaining" },
                  ] as const).map(({ value, label, highlight }) => (
                    <div key={label} className="bg-slate-50 dark:bg-zinc-700/50 rounded-lg px-3 py-2">
                      <div className={clsx(
                        "text-xl font-bold tabular-nums",
                        highlight ? "text-brand-600 dark:text-brand-400" : "text-slate-700 dark:text-zinc-200"
                      )}>
                        {value}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">{label}</div>
                    </div>
                  ))}
                </div>

                {/* Time + keep-open notice */}
                <p className="text-xs text-slate-400 dark:text-zinc-500 text-center">
                  {etaSec !== null
                    ? `~${etaSec}s remaining`
                    : "Calculating remaining time…"}
                  {" · "}Please keep this page open.
                </p>

                {/* Live match summary (once we have sheets) */}
                {processed > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {matchedSoFar > 0 && (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 font-medium">
                        ✓ {matchedSoFar} verified
                      </span>
                    )}
                    {reviewSoFar > 0 && (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400 font-medium">
                        ⚑ {reviewSoFar} need review
                      </span>
                    )}
                    {errorsSoFar > 0 && (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-200 dark:bg-amber-900/40 text-amber-900 dark:text-amber-300 font-medium">
                        ⚠ {errorsSoFar} require attention
                      </span>
                    )}
                  </div>
                )}

                {/* Scrollable sheet chips */}
                {sheets.length > 0 && (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {sheets.map((s) => (
                      <SheetChip key={s.sheetId} sheet={s} />
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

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
                  <span className="text-xs px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 font-medium">
                    ✓ {matchedCount} verified
                  </span>
                )}
                {needsReviewCount > 0 && (
                  <span className="text-xs px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400 font-medium">
                    ⚑ {needsReviewCount} need review
                  </span>
                )}
                {errorCount > 0 && (
                  <span className="text-xs px-3 py-1 rounded-full bg-amber-200 dark:bg-amber-900/40 text-amber-900 dark:text-amber-300 font-medium">
                    ⚠ {errorCount} require attention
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
