"use client";

import { useRef, useState } from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

type Props = {
  examId: string;
  studentId: string;
  onPrefill: (rawAnswers: Record<string, string | null>) => void;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Map structured error codes from the OMR pipeline to short human-readable
 * messages.  Mirrors the logic in OmrUploadModal.humanizeError but scoped to
 * the codes this single-student endpoint can surface.
 */
function humanizeError(code: string | null): string {
  if (!code) return "Unknown error.";

  if (code.startsWith("low_ocr_confidence:")) {
    const val = code.split(":")[1]?.trim() ?? "";
    return `OCR confidence too low${val ? ` (${val})` : ""}.`;
  }
  if (code.startsWith("page_not_detected"))
    return "Cannot locate the answer sheet — place it on a contrasting background, fully in frame, with no glare.";
  if (code.startsWith("no_fiducials"))
    return "Corner markers not detected.";
  if (code.startsWith("grid_detection_failed"))
    return "Could not locate the answer grid — re-scan flatter and fully in frame.";
  if (code.startsWith("confidence_gate"))
    return "Scan quality too poor — place the sheet flat and retake the photo.";
  if (code.startsWith("decode_failed"))
    return "Image unreadable.";
  if (code.startsWith("validation_failed:")) {
    const detail = code.replace("validation_failed:", "").trim();
    if (detail.startsWith("resolution_too_low")) return "Image resolution too low.";
    if (detail.startsWith("aspect_ratio_mismatch")) return "Wrong page size or orientation.";
    if (detail.startsWith("dpi_too_low")) return "Image DPI too low.";
    return "Validation failed.";
  }
  if (code.startsWith("pipeline_error:")) return "Pipeline exception.";
  if (code === "OMR service unavailable") return "OMR service offline.";

  // Fallback: show the raw code so nothing is silently swallowed
  return `Processing error: ${code}`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SingleScanUploadButton({ examId, studentId, onPrefill }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setPending(true);
    setError(null);

    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch(
        `/api/exams/${examId}/students/${studentId}/scan-upload`,
        { method: "POST", body: fd }
      );

      if (res.ok) {
        const data = await res.json() as {
          rawAnswers: Record<string, string | null>;
          bubbleIssues: unknown;
          processingError: string | null;
        };
        if (data.processingError) {
          setError(
            humanizeError(data.processingError) ||
              "Could not read this scan. Try another image."
          );
        } else {
          onPrefill(data.rawAnswers);
        }
      } else {
        if (res.status === 503) {
          setError("OMR scanner service is offline. Use manual entry.");
        } else if (res.status === 403) {
          setError("Access denied.");
        } else {
          setError("Upload failed. Please try again.");
        }
      }
    } finally {
      setPending(false);
      // Reset so the same file can be re-selected
      e.target.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <button
          onClick={() => uploadInputRef.current?.click()}
          disabled={pending}
          className="text-xs px-2 py-1 rounded border border-slate-300 dark:border-zinc-600
                     text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800
                     disabled:opacity-50 transition-colors"
        >
          {pending ? "Scanning…" : "Upload Scan"}
        </button>
        <button
          onClick={() => cameraInputRef.current?.click()}
          disabled={pending}
          className="text-xs px-2 py-1 rounded border border-slate-300 dark:border-zinc-600
                     text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800
                     disabled:opacity-50 transition-colors"
        >
          Camera
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {/* Hidden file inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/jpeg,image/png"
        className="hidden"
        onChange={handleFile}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFile}
      />
    </div>
  );
}
