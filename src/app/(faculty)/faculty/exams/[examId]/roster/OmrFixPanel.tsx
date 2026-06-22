"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { BubbleIssue, EnrolledStudent, ReviewSheet } from "./OmrReviewTable";
import { OmrReuploadModal } from "./OmrReuploadModal";

// ── Constants ────────────────────────────────────────────────────────────────

const CHOICES = ["A", "B", "C", "D", "E"] as const;

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  sheet: ReviewSheet;
  enrolledStudents: EnrolledStudent[];
  onSheetUpdated: (sheet: ReviewSheet) => void;
  onClose: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function OmrFixPanel({
  sheet,
  enrolledStudents,
  onSheetUpdated,
  onClose,
}: Props) {
  // Local copy of answers — user edits here, saved to server on "Save Changes"
  const [pendingAnswers, setPendingAnswers] = useState<
    Record<string, string | null>
  >({ ...sheet.rawAnswers });

  // Student picker
  const [studentSearch, setStudentSearch] = useState(
    sheet.matchStatus === "UNMATCHED"
      ? (sheet.detectedStudentNo ?? sheet.detectedName ?? "")
      : ""
  );
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Re-upload modal
  const [showReupload, setShowReupload] = useState(false);

  // Answer save
  const [savingAnswers, setSavingAnswers] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [answerSaved, setAnswerSaved] = useState(false);

  // ── Student picker filter ─────────────────────────────────────────────────

  const filteredStudents = enrolledStudents.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.studentNumber.toLowerCase().includes(q) ||
      s.firstName.toLowerCase().includes(q) ||
      s.lastName.toLowerCase().includes(q)
    );
  });

  // ── Assign student ────────────────────────────────────────────────────────

  async function assignStudent(studentId: string | null) {
    setAssigning(true);
    setAssignError(null);
    try {
      const res = await fetch(`/api/omr-sheets/${sheet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchedStudentId: studentId }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(text);
      }
      const data = (await res.json()) as {
        sheet: { id: string; matchStatus: string };
      };
      const student = studentId
        ? enrolledStudents.find((s) => s.id === studentId)
        : null;
      onSheetUpdated({
        ...sheet,
        matchedStudentId: studentId,
        matchStatus: data.sheet.matchStatus as ReviewSheet["matchStatus"],
        matchedStudentNumber: student?.studentNumber ?? null,
        matchedStudentName: student
          ? `${student.lastName}, ${student.firstName}`
          : null,
        rawAnswers: pendingAnswers, // keep local edits in sync
      });
    } catch (err) {
      setAssignError(String(err));
    } finally {
      setAssigning(false);
    }
  }

  // ── Save answers ──────────────────────────────────────────────────────────

  async function saveAnswers() {
    // Only send keys that changed
    const changed: Record<string, string | null> = {};
    for (const [q, v] of Object.entries(pendingAnswers)) {
      if (v !== sheet.rawAnswers[q]) changed[q] = v;
    }
    if (Object.keys(changed).length === 0) {
      setAnswerSaved(true);
      return;
    }

    setSavingAnswers(true);
    setAnswerError(null);
    setAnswerSaved(false);
    try {
      const res = await fetch(`/api/omr-sheets/${sheet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawAnswers: changed }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(text);
      }
      onSheetUpdated({ ...sheet, rawAnswers: { ...pendingAnswers } });
      setAnswerSaved(true);
    } catch (err) {
      setAnswerError(String(err));
    } finally {
      setSavingAnswers(false);
    }
  }

  // ── Bubble issues indexed by question number ──────────────────────────────

  const issuesByQ = new Map<number, BubbleIssue>(
    sheet.bubbleIssues.map((bi) => [bi.question, bi])
  );

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="fixed inset-0 z-[60] flex">
      {/* Left: scan image (dark background) */}
      <div className="w-2/5 bg-slate-900 flex items-center justify-center overflow-auto p-4 shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/omr-sheets/${sheet.id}/image`}
          alt="Scan"
          className="max-w-full max-h-full object-contain"
        />
      </div>

      {/* Right: edit panel */}
      <div className="w-3/5 bg-white dark:bg-zinc-900 flex flex-col border-l border-slate-200 dark:border-zinc-700">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-700 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Fix Sheet</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Detected:{" "}
              <span className="font-mono">
                {sheet.detectedStudentNo ?? "—"}
              </span>
              {" · "}
              {sheet.detectedName ?? "No name detected"}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* ── Re-upload banner for ERROR sheets ── */}
          {sheet.matchStatus === "ERROR" && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-sm text-amber-800 dark:text-amber-300">
                This sheet could not be processed. Upload a clearer scan to continue.
              </p>
              <button
                onClick={() => setShowReupload(true)}
                className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200 underline whitespace-nowrap transition-colors"
              >
                Re-upload image
              </button>
            </div>
          )}

          {/* ── Student assignment ── */}
          <section>
            <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
              Student Assignment
            </h4>

            {/* Current assignment */}
            {sheet.matchedStudentName && (
              <div className="flex items-center gap-2 mb-3 px-3 py-2 bg-green-50 border border-green-200 rounded-lg">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-green-900 truncate">
                    {sheet.matchedStudentName}
                  </div>
                  <div className="text-xs font-mono text-green-700">
                    {sheet.matchedStudentNumber}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => assignStudent(null)}
                  disabled={assigning}
                  className="text-green-600 hover:text-red-600 transition-colors text-lg leading-none"
                  aria-label="Clear student assignment"
                >
                  ×
                </button>
              </div>
            )}

            {assignError && (
              <p className="text-xs text-red-600 mb-2">{assignError}</p>
            )}

            {/* Search input */}
            <input
              type="search"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Search by name or student #…"
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 outline-none focus:ring-2 focus:ring-slate-400 focus:border-transparent mb-2"
            />

            {/* Student list */}
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-40 overflow-y-auto">
              {filteredStudents.length === 0 && (
                <p className="text-xs text-slate-400 p-3 text-center">
                  No students found
                </p>
              )}
              {filteredStudents.slice(0, 30).map((s) => {
                const isCurrent = s.id === sheet.matchedStudentId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => !isCurrent && assignStudent(s.id)}
                    disabled={assigning || isCurrent}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                      isCurrent
                        ? "bg-brand-50 cursor-default"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-mono text-xs text-slate-400 shrink-0 w-24">
                      {s.studentNumber}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-zinc-100 truncate flex-1">
                      {s.lastName}, {s.firstName}
                    </span>
                    {isCurrent && (
                      <span className="text-xs text-brand-600 shrink-0">
                        ✓ assigned
                      </span>
                    )}
                  </button>
                );
              })}
              {filteredStudents.length > 30 && (
                <p className="text-xs text-slate-400 px-3 py-1.5 text-center border-t border-slate-100">
                  Showing 30 of {filteredStudents.length} — narrow your search
                </p>
              )}
            </div>
          </section>

          {/* ── Answer grid — 3 columns × 25 rows ── */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Answers{" "}
                {sheet.bubbleIssues.length > 0 && (
                  <span className="text-amber-700 normal-case font-normal">
                    ({sheet.bubbleIssues.length} flagged)
                  </span>
                )}
              </h4>
              <div className="flex items-center gap-2">
                {answerSaved && (
                  <span className="text-xs text-green-700">✓ Saved</span>
                )}
                {answerError && (
                  <span className="text-xs text-red-600">{answerError}</span>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={saveAnswers}
                  disabled={savingAnswers}
                >
                  {savingAnswers ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </div>

            {/* 3 columns of 25 questions — col1: 1-25, col2: 26-50, col3: 51-75 */}
            <div className="grid grid-cols-3 gap-x-3 gap-y-0.5">
              {Array.from({ length: 25 }, (_, row) =>
                [row + 1, row + 26, row + 51]
              ).flat().map((qNum) => {
                const key = String(qNum);
                const current = pendingAnswers[key] ?? null;
                const issue = issuesByQ.get(qNum);

                return (
                  <div
                    key={qNum}
                    className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs ${
                      issue ? "bg-amber-50 border border-amber-200" : ""
                    }`}
                    title={
                      issue
                        ? `Issue: ${issue.issue_type} — choices: ${issue.choices.join(", ")}`
                        : undefined
                    }
                  >
                    {/* Question number */}
                    <span className="font-mono text-slate-400 w-5 shrink-0 text-right text-xs">
                      {qNum}
                    </span>

                    {/* Choice buttons A–E */}
                    {CHOICES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          setPendingAnswers((prev) => ({
                            ...prev,
                            [key]: c === current ? null : c,
                          }))
                        }
                        className={`w-5 h-5 rounded text-xs font-semibold transition-colors ${
                          current === c
                            ? "bg-brand-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                        aria-label={`Q${qNum} answer ${c}`}
                        aria-pressed={current === c}
                      >
                        {c}
                      </button>
                    ))}

                    {/* Blank button */}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAnswers((prev) => ({
                          ...prev,
                          [key]: null,
                        }))
                      }
                      className={`w-5 h-5 rounded text-xs font-semibold transition-colors ${
                        current === null
                          ? "bg-slate-500 text-white"
                          : "bg-slate-100 text-slate-400 hover:bg-slate-200"
                      }`}
                      aria-label={`Q${qNum} blank`}
                      aria-pressed={current === null}
                      title="Blank"
                    >
                      –
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {showReupload && (
        <OmrReuploadModal
          sheetId={sheet.id}
          processingError={sheet.processingError ?? null}
          onSuccess={(updatedSheet) => {
            setShowReupload(false);
            onSheetUpdated(updatedSheet as ReviewSheet);
          }}
          onClose={() => setShowReupload(false)}
        />
      )}
    </div>
  );
}
