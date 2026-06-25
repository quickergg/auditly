"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

// ── Types ─────────────────────────────────────────────────────────────────────

type Phase = "idle" | "uploading" | "success" | "error";

type Props = {
  sheetId: string;
  processingError: string | null;
  onSuccess: (updatedSheet: unknown) => void;
  onClose: () => void;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Map structured error codes from the Python pipeline to short human-readable labels.
 * Mirrors the same mapping in OmrUploadModal.tsx.
 */
function humanizeError(code: string): string {
  if (code.startsWith("low_ocr_confidence:")) {
    const val = code.split(":")[1]?.trim() ?? "";
    return `OCR confidence too low${val ? ` (${val})` : ""}`;
  }
  if (code.startsWith("page_not_detected"))
    return "Cannot locate the answer sheet — place it on a contrasting background, fully in frame, with no glare.";
  if (code.startsWith("no_fiducials")) return "Corner markers not detected";
  if (code.startsWith("grid_detection_failed"))
    return "Couldn't locate the answer grid — re-scan flatter and fully in frame";
  if (code.startsWith("confidence_gate"))
    return "Scan quality too poor — place the sheet flat and retake the photo";
  if (code.startsWith("decode_failed")) return "Image unreadable";
  if (code.startsWith("validation_failed:")) {
    const detail = code.replace("validation_failed:", "").trim();
    if (detail.startsWith("resolution_too_low")) return "Image resolution too low";
    if (detail.startsWith("aspect_ratio_mismatch")) return "Wrong page size / orientation";
    if (detail.startsWith("dpi_too_low")) return "Image DPI too low";
    return "Validation failed";
  }
  if (code.startsWith("pipeline_error:")) return "Pipeline exception";
  if (code === "OMR service unavailable") return "OMR service offline";
  return code;
}

// ── Main component ────────────────────────────────────────────────────────────

export function OmrReuploadModal({ sheetId, processingError, onSuccess, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Escape key handler ──────────────────────────────────────────────────────

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && phase !== "uploading") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [phase, onClose]);

  // ── Auto-close after success ────────────────────────────────────────────────

  useEffect(() => {
    if (phase === "success") {
      const timer = setTimeout(() => onClose(), 1500);
      return () => clearTimeout(timer);
    }
  }, [phase, onClose]);

  // ── Upload handler ──────────────────────────────────────────────────────────

  async function handleReupload() {
    if (!file || phase === "uploading") return;

    setPhase("uploading");
    setErrorMsg(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch(`/api/omr-sheets/${sheetId}/reupload`, {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const updated = await res.json();
        setPhase("success");
        onSuccess(updated);
        return;
      }

      // Error responses
      if (res.status === 409) {
        setErrorMsg("This sheet is already confirmed and cannot be replaced.");
      } else if (res.status === 503) {
        setErrorMsg("OMR scanner service is offline. Try again later.");
      } else {
        setErrorMsg("Upload failed. Please try again.");
      }
      setPhase("error");
    } catch {
      setErrorMsg("Upload failed. Please try again.");
      setPhase("error");
    }
  }

  const isUploading = phase === "uploading";

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isUploading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="omr-reupload-modal-title"
        className="w-full max-w-md bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in flex flex-col"
      >
        {/* ── Header ── */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-zinc-700 flex items-start justify-between gap-4">
          <div>
            <h2
              id="omr-reupload-modal-title"
              className="text-sm font-semibold text-slate-900 dark:text-zinc-100"
            >
              Re-upload Scan
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Replace the image for this failed sheet
            </p>
          </div>
          {!isUploading && (
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors -mt-0.5 shrink-0"
              aria-label="Close"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          )}
        </div>

        {/* ── Body ── */}
        <div className="px-6 py-5 space-y-4">
          {/* Processing error banner */}
          {processingError && (
            <div className="flex gap-2.5 px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
              <svg
                className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
              <p className="text-xs text-amber-900 dark:text-amber-300">
                Could not process this sheet:{" "}
                <span className="font-medium">{humanizeError(processingError)}</span>
              </p>
            </div>
          )}

          <p className="text-sm text-slate-600 dark:text-zinc-300">
            Please upload a clearer scan of this sheet.
          </p>

          {/* File input */}
          <div>
            <label
              htmlFor="reupload-file-input"
              className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Choose replacement image
            </label>
            <label
              htmlFor="reupload-file-input"
              className="flex items-center gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-zinc-600 bg-slate-50 dark:bg-zinc-700/50 cursor-pointer hover:border-slate-300 dark:hover:border-zinc-500 hover:bg-white dark:hover:bg-zinc-700 transition-colors"
            >
              <svg
                className="w-5 h-5 text-slate-400 dark:text-zinc-400 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
              <span className="text-sm text-slate-600 dark:text-zinc-300 truncate">
                {file ? file.name : "Browse for image…"}
              </span>
              {file && (
                <span className="ml-auto text-xs text-slate-400 dark:text-zinc-500 shrink-0">
                  {(file.size / 1024).toFixed(0)} KB
                </span>
              )}
            </label>
            <input
              ref={fileInputRef}
              id="reupload-file-input"
              type="file"
              accept="image/jpeg,image/png"
              className="hidden"
              onChange={(e) => {
                const selected = e.target.files?.[0] ?? null;
                setFile(selected);
                if (phase === "error") {
                  setPhase("idle");
                  setErrorMsg(null);
                }
              }}
            />
            <p className="mt-1.5 text-xs text-slate-400 dark:text-zinc-500">
              JPEG or PNG only — max 20 MB
            </p>
          </div>

          {/* Success message */}
          {phase === "success" && (
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
              <svg
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                Sheet re-processed successfully.
              </p>
            </div>
          )}

          {/* Inline error message */}
          {errorMsg && (
            <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-zinc-700 flex items-center justify-end gap-3">
          <Button variant="ghost" onClick={onClose} disabled={isUploading}>
            Cancel
          </Button>
          <Button
            onClick={handleReupload}
            disabled={!file || isUploading || phase === "success"}
          >
            {isUploading ? "Uploading…" : "Re-upload"}
          </Button>
        </div>
      </div>
    </div>
  );
}
