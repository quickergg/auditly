# Slice 8D: Review UI + Confirm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a full-screen review table to the exam roster page where faculty can inspect each scanned sheet, fix unmatched students or bad answers via a side panel, and bulk-save all confirmed sheets into ExamAttempt records.

**Architecture:** `OmrReviewTable` (full-screen overlay client component) fetches `GET /api/omr-uploads/[id]`, renders a color-coded table with checkboxes and a "Save N sheets" button. `OmrFixPanel` (second overlay, rendered above the review table) shows the raw scan image on the left and an editable 75-question answer grid + student picker on the right; it PATCHes changes via `PATCH /api/omr-sheets/[id]`. After confirm (`POST /api/omr-uploads/[id]/confirm`), `router.refresh()` updates the roster scores. The enrolled student list flows from the server page → `RosterTable` → `OmrReviewTable` → `OmrFixPanel` as a prop.

**Tech Stack:** Next.js 14 App Router, React client components (`"use client"`), `useRouter` from `next/navigation`, TypeScript strict, Tailwind utility classes only. No new npm dependencies.

---

## Context: Codebase

- Project root: `K:\Capstone-Project\auditly-project`
- Roster page server component: `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx`
  - Already fetches `exam.class.enrollments` with full student data — just needs to derive a flat `enrolledStudents` array and pass it as a new prop to `RosterTable`
- `RosterTable`: `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx` (`"use client"`)
  - Already has `completedUploadId` state from Slice 8C
  - Already has dismissible banner — Task 3 replaces it with a "Review Results" button and auto-opens `OmrReviewTable`
- APIs (all built in Slice 8B, all use `requireRole(["FACULTY"])` + ownership check):
  - `GET /api/omr-uploads/[id]` → `{ upload: { id, examId, status, createdAt, sheets: ReviewSheet[] } }`
  - `PATCH /api/omr-sheets/[id]` → body `{ matchedStudentId?: string | null, rawAnswers?: Record<string, string | null> }` → `{ sheet: { id, matchStatus } }`
  - `GET /api/omr-sheets/[id]/image` → streams image file (auth via session cookie — works with `<img src=...>`)
  - `POST /api/omr-uploads/[id]/confirm` → body `{ sheetIds: string[] }` → `{ saved: number, skipped: Array<{ sheetId: string, reason: string }> }`
- `Button` from `@/components/ui/Button` — variants: `primary | secondary | ghost | danger`, sizes: `sm | md`
- Custom Tailwind classes: `shadow-card-hover`, `animate-in`, `.page-title`, `.body-text`
- `useRouter` from `"next/navigation"` for `router.refresh()` after confirm

---

## File Structure

```
src/app/(faculty)/faculty/exams/[examId]/roster/
  OmrReviewTable.tsx   — NEW: full-screen review table overlay; fetches upload data;
                         checkboxes; "Save N sheets" confirm button; mounts OmrFixPanel.
  OmrFixPanel.tsx      — NEW: image + 75-question answer grid + student picker; PATCHes sheet.
  RosterTable.tsx      — MODIFY: add enrolledStudents prop; replace banner with
                         "Review Results" button + OmrReviewTable conditional render.
  page.tsx             — MODIFY: derive enrolledStudents from enrollments; pass as new prop.
```

---

## Task 1: OmrReviewTable (with fix panel stub)

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/roster/OmrReviewTable.tsx`

No TDD for client components. Verify with `npx tsc --noEmit` only.

- [ ] **Step 1: Create OmrReviewTable.tsx**

Create `src/app/(faculty)/faculty/exams/[examId]/roster/OmrReviewTable.tsx`:

```typescript
"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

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
      row: "bg-green-50",
      badge: "bg-green-100 text-green-800",
      label: "Matched",
    };
  }
  if (sheet.matchStatus === "MATCHED" && sheet.bubbleIssues.length > 0) {
    return {
      row: "bg-amber-50",
      badge: "bg-amber-100 text-amber-800",
      label: "Needs Fix",
    };
  }
  if (sheet.matchStatus === "DUPLICATE") {
    return {
      row: "bg-purple-50",
      badge: "bg-purple-100 text-purple-800",
      label: "Duplicate",
    };
  }
  if (sheet.matchStatus === "UNMATCHED") {
    return {
      row: "bg-red-50",
      badge: "bg-red-100 text-red-800",
      label: "Unmatched",
    };
  }
  // ERROR
  return {
    row: "bg-red-50",
    badge: "bg-red-200 text-red-900",
    label: "Error",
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
        const text = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(text);
      }
      const data = (await res.json()) as {
        saved: number;
        skipped: Array<{ sheetId: string; reason: string }>;
      };
      setSaveResult({ saved: data.saved, skipped: data.skipped.length });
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
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      {/* ── Header ── */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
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
            disabled={selected.size === 0 || saving || !!saveResult}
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
            <div className="grid grid-cols-[2rem_2fr_2fr_7rem_6rem_6rem_7rem] gap-3 px-4 py-2 bg-slate-50 text-xs font-medium text-slate-500 uppercase tracking-wide border-b border-slate-200">
              <input
                type="checkbox"
                checked={
                  sheets.length > 0 && selected.size === sheets.length
                }
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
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
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      aria-label={`Select sheet ${sheet.detectedStudentNo ?? sheet.id}`}
                    />

                    {/* Detected info */}
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">
                        {sheet.detectedName ?? (
                          <span className="text-slate-400 italic">
                            Not detected
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        {sheet.detectedStudentNo ?? "—"}
                      </div>
                    </div>

                    {/* Matched student */}
                    <div className="min-w-0">
                      {sheet.matchedStudentName ? (
                        <div>
                          <div className="font-medium text-slate-900 truncate">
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
                    <div className="flex justify-end">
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

      {/* ── Fix panel stub — replaced in Task 2 ── */}
      {fixingSheetId && !fixingSheet && null}
      {fixingSheet && (
        // OmrFixPanel is added in Task 2. For now, a placeholder panel.
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-2xl p-6 shadow-xl space-y-3 max-w-sm w-full">
            <p className="text-sm font-semibold text-slate-900">Fix Sheet</p>
            <p className="text-xs text-slate-500">
              Sheet: {fixingSheet.detectedStudentNo ?? fixingSheet.id}
            </p>
            <p className="text-xs text-amber-700">
              Full fix panel implemented in Task 2.
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setFixingSheetId(null)}
            >
              Close
            </Button>
          </div>
        </div>
      )}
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
git add "src/app/(faculty)/faculty/exams/[examId]/roster/OmrReviewTable.tsx"
git commit -m "feat(8d): OmrReviewTable — color-coded sheet list, selection, confirm flow"
```

---

## Task 2: OmrFixPanel + wire into OmrReviewTable

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/roster/OmrFixPanel.tsx`
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/OmrReviewTable.tsx`

- [ ] **Step 1: Create OmrFixPanel.tsx**

Create `src/app/(faculty)/faculty/exams/[examId]/roster/OmrFixPanel.tsx`:

```typescript
"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { BubbleIssue, EnrolledStudent, ReviewSheet } from "./OmrReviewTable";

// ── Constants ────────────────────────────────────────────────────────────────

const CHOICES = ["A", "B", "C", "D", "E"] as const;
type Choice = (typeof CHOICES)[number];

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
      <div className="w-3/5 bg-white flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Fix Sheet</h3>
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
                        ? "bg-indigo-50 cursor-default"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-mono text-xs text-slate-400 shrink-0 w-24">
                      {s.studentNumber}
                    </span>
                    <span className="font-medium text-slate-900 truncate flex-1">
                      {s.lastName}, {s.firstName}
                    </span>
                    {isCurrent && (
                      <span className="text-xs text-indigo-600 shrink-0">
                        ✓ assigned
                      </span>
                    )}
                  </button>
                );
              })}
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

            {/* 3 columns of 25 questions */}
            <div className="grid grid-cols-3 gap-x-3 gap-y-0.5">
              {Array.from({ length: 75 }, (_, i) => {
                const qNum = i + 1;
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
                            ? "bg-indigo-600 text-white"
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
    </div>
  );
}
```

- [ ] **Step 2: Replace the fix panel stub in OmrReviewTable.tsx**

Read `src/app/(faculty)/faculty/exams/[examId]/roster/OmrReviewTable.tsx`.

Find the import block at the top and add the OmrFixPanel import:
```typescript
import { OmrFixPanel } from "./OmrFixPanel";
```

Find the stub comment block at the bottom of the component (the `{/* ── Fix panel stub — replaced in Task 2 ── */}` section) and replace the entire stub with:

```typescript
      {/* ── Fix panel (OmrFixPanel) ── */}
      {fixingSheet && (
        <OmrFixPanel
          sheet={fixingSheet}
          enrolledStudents={enrolledStudents}
          onSheetUpdated={(updated) => {
            handleSheetUpdated(updated);
            setFixingSheetId(null);
          }}
          onClose={() => setFixingSheetId(null)}
        />
      )}
```

Also remove the now-unused line `{fixingSheetId && !fixingSheet && null}`.

- [ ] **Step 3: TypeScript check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/roster/OmrFixPanel.tsx"
git add "src/app/(faculty)/faculty/exams/[examId]/roster/OmrReviewTable.tsx"
git commit -m "feat(8d): OmrFixPanel — image viewer, 75-question grid, student picker"
```

---

## Task 3: Wire into RosterTable + page.tsx

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx`
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`

- [ ] **Step 1: Update page.tsx — derive and pass enrolledStudents**

Read `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx`.

After the existing `const rows = ...` derivation (around line 35), add:

```typescript
  const enrolledStudents = exam.class.enrollments.map((e) => ({
    id: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));
```

Then find the `<RosterTable ... />` JSX and add the new prop:
```tsx
        <RosterTable
          examId={exam.id}
          examStatus={exam.status as Status}
          passingPercent={exam.passingPercent}
          totalItems={exam.totalItems}
          questions={exam.questions}
          rows={rows}
          enrolledStudents={enrolledStudents}
        />
```

- [ ] **Step 2: Update RosterTable.tsx — add enrolledStudents prop + review table**

Read `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`.

**a) Add OmrReviewTable import** (after the existing OmrUploadModal import):
```typescript
import { OmrReviewTable, type EnrolledStudent } from "./OmrReviewTable";
```

**b) Add `enrolledStudents` to Props interface** (after existing `rows: Row[]`):
```typescript
  enrolledStudents: EnrolledStudent[];
```

**c) Add `enrolledStudents` to the destructured props** (in the function signature):
```typescript
export function RosterTable({
  examId,
  examStatus,
  passingPercent,
  totalItems,
  questions,
  rows: initialRows,
  enrolledStudents,
}: Props) {
```

**d) Add `showReviewTable` state** (alongside the existing `showOmrModal`, `completedUploadId`, `omrBannerDismissed` states):
```typescript
  const [showReviewTable, setShowReviewTable] = useState(false);
```

**e) Replace the existing banner** (find the `{/* OMR upload completion banner ... */}` block and replace the entire `{completedUploadId && !omrBannerDismissed && (...)}` div with):
```tsx
      {/* OMR upload complete — show Review Results button */}
      {completedUploadId && !showReviewTable && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-indigo-50 border border-indigo-200 rounded-lg text-sm">
          <div className="flex items-center gap-2">
            <span className="text-indigo-600">✓</span>
            <span className="text-indigo-900 font-medium">Scan upload complete</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowReviewTable(true)}
            >
              Review Results →
            </Button>
            <button
              onClick={() => setCompletedUploadId(null)}
              className="text-indigo-400 hover:text-indigo-600 transition-colors"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        </div>
      )}
```

**f) Remove the `omrBannerDismissed` state** (it's replaced by `showReviewTable`):
Remove this line:
```typescript
  const [omrBannerDismissed, setOmrBannerDismissed] = useState(false);
```

**g) Update OmrUploadModal onComplete** to remove `setOmrBannerDismissed(false)`:
```tsx
          onComplete={(uploadId) => {
            setCompletedUploadId(uploadId);
          }}
```

**h) Update OmrUploadModal onClose** to auto-open review table when upload completed:
```tsx
          onClose={() => {
            setShowOmrModal(false);
            if (completedUploadId) setShowReviewTable(true);
          }}
```

**i) Add OmrReviewTable render** (immediately before the `{showOmrModal && <OmrUploadModal ... />}` block):
```tsx
      {showReviewTable && completedUploadId && (
        <OmrReviewTable
          uploadId={completedUploadId}
          enrolledStudents={enrolledStudents}
          onClose={() => {
            setShowReviewTable(false);
            setCompletedUploadId(null);
          }}
        />
      )}
```

- [ ] **Step 3: TypeScript check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Common issues:
- `Property 'enrolledStudents' does not exist on type 'Props'` → you forgot step (b)
- `Cannot find module './OmrReviewTable'` → check import path
- `Property 'omrBannerDismissed' is not defined` → you have a reference to the removed state somewhere; search and remove it

- [ ] **Step 4: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx"
git add "src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx"
git commit -m "feat(8d): wire OmrReviewTable into RosterTable; pass enrolledStudents from page"
```

---

## Task 4: Build Verification

**Files:** No new files.

- [ ] **Step 1: Type-check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no errors. Common issues:
- `Property 'bubbleIssues' missing` on `ReviewSheet` — check that `BubbleIssue` is exported from `OmrReviewTable.tsx` and imported correctly in `OmrFixPanel.tsx`
- `Type 'string' is not assignable to type '"MATCHED" | "UNMATCHED" | "DUPLICATE" | "ERROR"'` — add a cast `as ReviewSheet["matchStatus"]` on the PATCH response

- [ ] **Step 2: Build**

```bash
npx next build
```

Expected: exits 0. All routes compile. Common issue: if Next.js complains about `<img>` in `OmrFixPanel.tsx` — the `// eslint-disable-next-line @next/next/no-img-element` comment above the `<img>` tag suppresses the lint error, but the actual build error is a Next.js lint step. If it fails, change the comment to:

```
{/* eslint-disable-next-line @next/next/no-img-element */}
```

- [ ] **Step 3: Run existing tests**

```bash
npx vitest run
```

Expected: all 60 existing tests pass. Slice 8D adds no new test files.

- [ ] **Step 4: Commit**

```bash
git commit -m "chore(8d): build, type-check, and regression tests verified" --allow-empty
```

---

## Slice 8D Complete

At this point the full OMR scan flow is working end-to-end:

1. Faculty clicks **Scan Upload** → `OmrUploadModal` opens → files uploaded → SSE chips stream in
2. On completion, "Review Results →" button appears / auto-opens `OmrReviewTable`
3. `OmrReviewTable` shows all sheets color-coded (green/amber/red/purple)
4. Faculty clicks **Fix →** on any sheet → `OmrFixPanel` opens:
   - Left: original scan image
   - Right: student picker + editable 75-question answer grid
5. Faculty checks rows to save → clicks **Save N sheets** → `POST /api/omr-uploads/[id]/confirm`
6. `router.refresh()` fires → roster scores update live

All existing analytics, score export, and student portal views work unchanged because confirm writes to the same `ExamAttempt` + `AttemptAnswer` tables.
