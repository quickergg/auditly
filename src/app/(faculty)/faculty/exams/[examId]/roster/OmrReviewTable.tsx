"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { OmrFixPanel } from "./OmrFixPanel";
import { OmrReuploadModal } from "./OmrReuploadModal";

// ── Shared types (exported so OmrFixPanel can import them) ────────────────────

export interface BubbleIssue {
  question: number;
  issue_type: string;
  choices: string[];
}

export interface ReviewSheet {
  id: string;
  matchStatus: "MATCHED" | "UNMATCHED" | "DUPLICATE" | "ERROR";
  detectedStudentNo: string | null;
  detectedName: string | null;
  ocrConfidence: number | null;
  matchedStudentId: string | null;
  matchedStudentNumber: string | null;
  matchedStudentName: string | null;
  rawAnswers: Record<string, string | null>; // keyed by question number as string "1"–"75"
  bubbleIssues: BubbleIssue[];
  savedAttemptId: string | null;
  processingError: string | null;
}

export interface EnrolledStudent {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
}

// ── Row style helper ──────────────────────────────────────────────────────────

function rowStyle(sheet: ReviewSheet): {
  row: string;
  badge: string;
  label: string;
} {
  if (sheet.matchStatus === "MATCHED" && sheet.bubbleIssues.length === 0) {
    return {
      row: "bg-emerald-50 dark:bg-emerald-900/10",
      badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
      label: "Verified",
    };
  }
  if (sheet.matchStatus === "MATCHED" && sheet.bubbleIssues.length > 0) {
    return {
      row: "bg-amber-50/60 dark:bg-amber-900/10",
      badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
      label: "Needs Review",
    };
  }
  if (sheet.matchStatus === "DUPLICATE") {
    return {
      row: "bg-purple-50 dark:bg-purple-900/10",
      badge: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
      label: "Duplicate",
    };
  }
  if (sheet.matchStatus === "UNMATCHED") {
    return {
      row: "bg-slate-50 dark:bg-zinc-800/60",
      badge: "bg-amber-100/70 text-amber-900 dark:bg-amber-900/25 dark:text-amber-400",
      label: "Unmatched",
    };
  }
  // ERROR → Requires Attention (amber, not red)
  return {
    row: "bg-amber-50/40 dark:bg-amber-900/10",
    badge: "bg-amber-200 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300",
    label: "Requires Attention",
  };
}

// ── Component props ───────────────────────────────────────────────────────────

interface Props {
  uploadId: string;
  enrolledStudents: EnrolledStudent[];
  onClose: () => void;
}

// ── Main component ────────────────────────────────────────────────────────────

export function OmrReviewTable({ uploadId, enrolledStudents, onClose }: Props) {
  const router = useRouter();

  const [sheets, setSheets] = useState<ReviewSheet[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [fixingSheetId, setFixingSheetId] = useState<string | null>(null);
  const [reuploadSheet, setReuploadSheet] = useState<{ id: string; processingError: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<{
    saved: number;
    skipped: number;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // ── Fetch upload + sheets ──────────────────────────────────────────────────

  const loadUpload = useCallback(async () => {
    try {
      const res = await fetch(`/api/omr-uploads/${uploadId}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        upload: { sheets: ReviewSheet[] };
      };
      const fetched = data.upload.sheets;
      setSheets(fetched);
      // Pre-select MATCHED rows with no bubble issues
      setSelected(
        new Set(
          fetched
            .filter(
              (s) =>
                s.matchStatus === "MATCHED" && s.bubbleIssues.length === 0
            )
            .map((s) => s.id)
        )
      );
    } catch (err) {
      setLoadError(String(err));
    }
  }, [uploadId]);

  useEffect(() => {
    loadUpload();
  }, [loadUpload]);

  // ── Sheet update callback (from OmrFixPanel) ──────────────────────────────

  function handleSheetUpdated(updated: ReviewSheet) {
    setSheets((prev) =>
      prev ? prev.map((s) => (s.id === updated.id ? updated : s)) : prev
    );
    // Deselect if the sheet became unresolvable
    if (
      updated.matchStatus === "UNMATCHED" ||
      updated.matchStatus === "ERROR"
    ) {
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(updated.id);
        return next;
      });
    }
  }

  // ── Selection ─────────────────────────────────────────────────────────────

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (!sheets) return;
    if (selected.size === sheets.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(sheets.map((s) => s.id)));
    }
  }

  // ── Confirm & Save ────────────────────────────────────────────────────────

  async function handleConfirm() {
    if (selected.size === 0 || saving) return;
    setSaving(true);
    setSaveError(null);
    setSaveResult(null);
    try {
      const res = await fetch(`/api/omr-uploads/${uploadId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheetIds: Array.from(selected) }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        saved: number;
        skipped: Array<{ sheetId: string; reason: string }>;
      };
      setSaveResult({ saved: data.saved, skipped: data.skipped.length });
      setSelected(new Set());
      router.refresh(); // Update roster scores
    } catch (err) {
      setSaveError(String(err));
    } finally {
      setSaving(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const fixingSheet = sheets?.find((s) => s.id === fixingSheetId) ?? null;

  const autoMatchedCount = sheets?.filter(
    (s) => s.matchStatus === "MATCHED" && s.bubbleIssues.length === 0
  ).length ?? 0;
  const needsReviewCount = sheets?.filter(
    (s) =>
      s.matchStatus !== "MATCHED" ||
      s.bubbleIssues.length > 0
  ).length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-zinc-900">
      {/* ── Header ── */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Review Scan Results
          </h2>
          {sheets && (
            <p className="text-xs text-slate-500 mt-0.5">
              {sheets.length} sheet{sheets.length !== 1 ? "s" : ""}
              {autoMatchedCount > 0 && (
                <span className="text-green-700 font-medium">
                  {" · "}
                  {autoMatchedCount} auto-matched
                </span>
              )}
              {needsReviewCount > 0 && (
                <span className="text-amber-700 font-medium">
                  {" · "}
                  {needsReviewCount} need review
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          {saveResult && (
            <span className="text-xs text-green-700 font-medium">
              ✓ {saveResult.saved} saved
              {saveResult.skipped > 0
                ? `, ${saveResult.skipped} skipped`
                : ""}
            </span>
          )}
          {saveError && (
            <span className="text-xs text-red-700">{saveError}</span>
          )}
          <Button
            onClick={handleConfirm}
            disabled={selected.size === 0 || saving}
          >
            {saving
              ? "Saving…"
              : `Save ${selected.size} sheet${selected.size !== 1 ? "s" : ""}`}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {saveResult ? "Close" : "Cancel"}
          </Button>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex-1 overflow-y-auto">
        {loadError && (
          <div className="m-6 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            {loadError}
          </div>
        )}

        {!sheets && !loadError && (
          <div className="flex items-center justify-center h-32 text-sm text-slate-500">
            Loading…
          </div>
        )}

        {sheets && (
          <div className="mx-6 my-4 rounded-lg border border-slate-200 overflow-hidden">
            {/* Table header */}
            <div className="grid grid-cols-[2rem_2fr_2fr_7rem_6rem_6rem_7rem] gap-3 px-4 py-2 bg-slate-50 dark:bg-zinc-800 text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wide border-b border-slate-200 dark:border-zinc-700">
              <input
                type="checkbox"
                checked={
                  sheets.length > 0 && selected.size === sheets.length
                }
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                aria-label="Select all"
              />
              <span>Detected Name / ID</span>
              <span>Assigned Student</span>
              <span>Status</span>
              <span>Answers</span>
              <span>Issues</span>
              <span className="text-right">Action</span>
            </div>

            {/* Rows */}
            <div className="divide-y divide-slate-100">
              {sheets.length === 0 && (
                <p className="text-sm text-slate-500 p-6 text-center">
                  No sheets in this upload.
                </p>
              )}
              {sheets.map((sheet) => {
                const style = rowStyle(sheet);
                const isChecked = selected.has(sheet.id);
                const answeredCount = Object.values(sheet.rawAnswers).filter(
                  Boolean
                ).length;
                const totalQ = Object.keys(sheet.rawAnswers).length;

                return (
                  <div
                    key={sheet.id}
                    className={`grid grid-cols-[2rem_2fr_2fr_7rem_6rem_6rem_7rem] gap-3 items-center px-4 py-3 text-sm ${style.row}`}
                  >
                    {/* Checkbox */}
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelect(sheet.id)}
                      className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                      aria-label={`Select sheet ${sheet.detectedStudentNo ?? sheet.id}`}
                    />

                    {/* Detected info */}
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                        {sheet.detectedName ?? (
                          <span className="text-slate-400 dark:text-zinc-500 italic">
                            Not detected
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-zinc-400">
                        {sheet.detectedStudentNo ?? "—"}
                      </div>
                    </div>

                    {/* Matched student */}
                    <div className="min-w-0">
                      {sheet.matchedStudentName ? (
                        <div>
                          <div className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                            {sheet.matchedStudentName}
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {sheet.matchedStudentNumber}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-xs">
                          Not assigned
                        </span>
                      )}
                    </div>

                    {/* Status badge */}
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.badge}`}
                    >
                      {style.label}
                    </span>

                    {/* Answers summary */}
                    <span className="text-xs text-slate-600">
                      {answeredCount}/{totalQ} filled
                    </span>

                    {/* Issues */}
                    <span className="text-xs">
                      {sheet.bubbleIssues.length > 0 ? (
                        <span className="text-amber-700 font-medium">
                          {sheet.bubbleIssues.length} issue
                          {sheet.bubbleIssues.length !== 1 ? "s" : ""}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </span>

                    {/* Action */}
                    <div className="flex justify-end gap-2">
                      {sheet.matchStatus === "ERROR" && !sheet.savedAttemptId && (
                        <button
                          onClick={() => setReuploadSheet({ id: sheet.id, processingError: sheet.processingError })}
                          className="text-xs font-medium text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 transition-colors"
                        >
                          Re-upload
                        </button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setFixingSheetId(sheet.id)}
                      >
                        Fix →
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Fix panel (OmrFixPanel) ── */}
      {fixingSheet && (
        <OmrFixPanel
          key={fixingSheet.id}
          sheet={fixingSheet}
          enrolledStudents={enrolledStudents}
          onSheetUpdated={handleSheetUpdated}
          onClose={() => setFixingSheetId(null)}
        />
      )}

      {/* ── Re-upload modal ── */}
      {reuploadSheet && (
        <OmrReuploadModal
          sheetId={reuploadSheet.id}
          processingError={reuploadSheet.processingError}
          onSuccess={(updatedSheet) => {
            setSheets(prev => prev ? prev.map(s => s.id === reuploadSheet.id ? { ...s, ...(updatedSheet as Partial<ReviewSheet>) } : s) : prev);
            setReuploadSheet(null);
          }}
          onClose={() => setReuploadSheet(null)}
        />
      )}
    </div>
  );
}
