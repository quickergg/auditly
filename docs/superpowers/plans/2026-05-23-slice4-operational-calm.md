# Slice 4: Operational Calm — Faculty UX Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce visual noise and friction across all faculty-facing screens through four targeted changes: AddStudentForm → modal, QuestionsEditor row-collapse pattern, SubmitConfirmModal to replace browser confirm(), and visual hierarchy standardisation.

**Architecture:** Purely presentational changes. Two new components (`AddStudentModal`, `SubmitConfirmModal`), seven modified files. No new API routes, no schema migrations, no new npm packages.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript 5, Tailwind CSS 3, existing design system tokens (`page-title`, `body-text`, `shadow-card`, `animate-in`).

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| Create | `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx` | Trigger button + overlay modal wrapping AddStudentForm; success flash |
| Create | `src/components/SubmitConfirmModal.tsx` | Reusable inline confirmation modal replacing browser `confirm()` |
| Modify | `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx` | Add `onSuccess` prop, fix password field type |
| Modify | `src/app/(faculty)/faculty/classes/[classId]/page.tsx` | Use AddStudentModal, use Badge for exam status chips |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` | Row-collapse pattern, hover-reveal chrome, remove Correct Text column |
| Modify | `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx` | Use SubmitConfirmModal instead of confirm() |
| Modify | `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx` | Auto-reset saved state after 3 s |
| Modify | `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` | page-title + breadcrumb standardisation |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx` | page-title + breadcrumb standardisation |

---

## Task 1: AddStudentModal — Progressive Disclosure

**Files:**
- Create: `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx`
- Modify: `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx`
- Modify: `src/app/(faculty)/faculty/classes/[classId]/page.tsx`

- [ ] **Step 1: Create AddStudentModal.tsx**

```tsx
// src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AddStudentForm } from "./AddStudentForm";

export function AddStudentModal({ classId }: { classId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [successName, setSuccessName] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  function handleSuccess(name: string) {
    setSuccessName(name);
    setTimeout(() => {
      setSuccessName(null);
      setOpen(false);
      router.refresh();
    }, 1500);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setSuccessName(null); }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        Add Student
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Add Student</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-5">
              {successName ? (
                <div className="flex items-center gap-3 py-6 justify-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100">
                    <svg className="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Student added</p>
                    <p className="text-xs text-slate-500 mt-0.5">{successName}</p>
                  </div>
                </div>
              ) : (
                <AddStudentForm classId={classId} onSuccess={handleSuccess} />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Update AddStudentForm.tsx — add onSuccess prop and fix password field**

Replace the entire file with:

```tsx
// src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function AddStudentForm({
  classId,
  onSuccess,
}: {
  classId: string;
  onSuccess?: (name: string) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: "", lastName: "", studentNumber: "",
    yearLevel: "4", email: "", password: "password123",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function set(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch(`/api/classes/${classId}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    const name = `${form.lastName}, ${form.firstName}`;
    setForm({ ...form, firstName: "", lastName: "", studentNumber: "", email: "" });
    if (onSuccess) {
      onSuccess(name);
    } else {
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="grid sm:grid-cols-6 gap-3 items-end">
      <div>
        <Label htmlFor="sn">Student #</Label>
        <Input id="sn" value={form.studentNumber} onChange={set("studentNumber")} required />
      </div>
      <div>
        <Label htmlFor="fn">First name</Label>
        <Input id="fn" value={form.firstName} onChange={set("firstName")} required />
      </div>
      <div>
        <Label htmlFor="ln">Last name</Label>
        <Input id="ln" value={form.lastName} onChange={set("lastName")} required />
      </div>
      <div>
        <Label htmlFor="yl">Year</Label>
        <Input id="yl" type="number" min={1} max={6} value={form.yearLevel} onChange={set("yearLevel")} required />
      </div>
      <div>
        <Label htmlFor="em">Email</Label>
        <Input id="em" type="email" value={form.email} onChange={set("email")} required />
      </div>
      <div>
        <Label htmlFor="pw">Password</Label>
        <Input id="pw" type="password" value={form.password} onChange={set("password")} required />
      </div>
      <div className="sm:col-span-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add student"}</Button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
```

- [ ] **Step 3: Update classes/[classId]/page.tsx — swap form for modal, add Badge for exam status**

Replace the entire file with:

```tsx
// src/app/(faculty)/faculty/classes/[classId]/page.tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { AddStudentModal } from "./AddStudentModal";

type ExamStatus = "DRAFT" | "PUBLISHED" | "CLOSED";
const statusVariant: Record<ExamStatus, "draft" | "published" | "closed"> = {
  DRAFT: "draft",
  PUBLISHED: "published",
  CLOSED: "closed",
};

export default async function ClassDetail({ params }: { params: { classId: string } }) {
  const user = (await getCurrentUser())!;
  const klass = await prisma.class.findUnique({
    where: { id: params.classId },
    include: {
      academicYear: true,
      enrollments: { include: { student: { include: { user: true } } } },
      exams: {
        orderBy: { createdAt: "desc" },
        include: {
          _count: {
            select: {
              questions: true,
              attempts: { where: { status: "SUBMITTED" } },
            },
          },
        },
      },
    },
  });
  if (!klass) notFound();
  if (klass.facultyId !== user.facultyId) redirect("/faculty");

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">{klass.name}</span>
      </div>

      <div>
        <h1 className="page-title">{klass.name}</h1>
        <p className="body-text mt-1">{klass.code} · {klass.academicYear.label}</p>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Students ({klass.enrollments.length})</h2>
          <AddStudentModal classId={klass.id} />
        </CardHeader>
        <CardBody>
          {klass.enrollments.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">No students enrolled yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Student #</TH><TH>Name</TH><TH>Year</TH><TH>Email</TH>
                  </TR>
                </THead>
                <TBody>
                  {klass.enrollments.map((e) => (
                    <TR key={e.studentId}>
                      <TD>{e.student.studentNumber}</TD>
                      <TD>{e.student.lastName}, {e.student.firstName}</TD>
                      <TD>{e.student.yearLevel}</TD>
                      <TD>{e.student.user.email}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Exams ({klass.exams.length})</h2>
          <Link href={`/faculty/classes/${klass.id}/new-exam`}>
            <Button size="sm">New exam</Button>
          </Link>
        </CardHeader>
        <CardBody>
          {klass.exams.length === 0 ? (
            <p className="text-sm text-slate-400">No exams yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {klass.exams.map((ex) => {
                const qCount = ex._count.questions;
                const scoredCount = ex._count.attempts;
                const enrolledCount = klass.enrollments.length;
                const qComplete = qCount >= ex.totalItems;
                return (
                  <li key={ex.id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href={`/faculty/exams/${ex.id}`} className="font-medium hover:underline">
                          {ex.title}
                        </Link>
                        <Badge variant={statusVariant[ex.status as ExamStatus]}>
                          {ex.status}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{ex.totalItems} items · pass {ex.passingPercent}%</span>
                        <span className={qComplete ? "text-green-700" : "text-amber-600"}>
                          {qCount}/{ex.totalItems} questions
                        </span>
                        {enrolledCount > 0 && (
                          <span className="text-slate-400">{scoredCount}/{enrolledCount} scored</span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Verify the page renders correctly**

Navigate to `http://localhost:3000/faculty/classes/{any-class-id}`.

Expected:
- Roster is the first (and only) thing visible in the Students card — no form visible.
- "Add Student" indigo button appears in the card header right slot.
- Clicking "Add Student" opens the modal overlay.
- Pressing ESC closes it.
- Clicking outside the panel closes it.
- Submitting a valid student shows the success flash ("Student added / Dela Cruz, Ana") then the modal closes and the roster refreshes.
- Exam status chips use the Badge component (styled, consistent).
- Password field in the modal form shows dots, not plain text.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/\[classId\]/AddStudentModal.tsx \
        src/app/\(faculty\)/faculty/classes/\[classId\]/AddStudentForm.tsx \
        src/app/\(faculty\)/faculty/classes/\[classId\]/page.tsx
git commit -m "feat: move AddStudentForm behind modal, fix password field, use Badge for exam status"
```

---

## Task 2: QuestionsEditor — Row Collapse Pattern

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

This task replaces the always-visible 5-choice pill row with a collapsed single-letter display at rest, expanding to full A–E pills on row focus. It also adds hover-reveal for drag handles and ⋯ menus, and removes the "Correct Text" column.

- [ ] **Step 1: Write the complete updated QuestionsEditor.tsx**

Replace the entire file with:

```tsx
// src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

type Choice = "A" | "B" | "C" | "D" | "E";
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

type Q = {
  number: number;
  prompt: string;
  choiceA: string;
  choiceB: string;
  choiceC: string;
  choiceD: string;
  choiceE: string;
  correctChoice: Choice;
  topic: string;
};

function blankQuestion(n: number): Q {
  return {
    number: n, prompt: "",
    choiceA: "", choiceB: "", choiceC: "", choiceD: "", choiceE: "",
    correctChoice: "A", topic: "",
  };
}

function isComplete(q: Q): boolean {
  return (
    q.prompt.trim().length > 0 &&
    CHOICES.every((c) => q[`choice${c}` as `choice${Choice}`].trim().length > 0)
  );
}

export function QuestionsEditor({
  examId,
  readOnly,
  totalItems,
  initial,
}: {
  examId: string;
  readOnly: boolean;
  totalItems: number;
  initial: Q[];
}) {
  const router = useRouter();

  // ── Rows ──────────────────────────────────────────────────────
  const [rows, setRows] = useState<Q[]>(() => {
    const byNum = new Map(initial.map((q) => [q.number, q]));
    return Array.from({ length: totalItems }, (_, i) => byNum.get(i + 1) ?? blankQuestion(i + 1));
  });

  // ── Focused row (collapse/expand) ──────────────────────────────
  const [focusedRow, setFocusedRow] = useState<number | null>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusedRow === null) return;
    function onMouseDown(e: MouseEvent) {
      if (tableRef.current && !tableRef.current.contains(e.target as Node)) {
        setFocusedRow(null);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [focusedRow]);

  // ── Row overflow menu ──────────────────────────────────────────
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (menuFor === null) return;
    function onMouseDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuFor(null);
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [menuFor]);

  // ── Choices modal (edit all A–E for one row) ───────────────────
  const [choicesFor, setChoicesFor] = useState<number | null>(null);
  const editingRow = choicesFor !== null
    ? (rows.find((r) => r.number === choicesFor) ?? null)
    : null;

  useEffect(() => {
    if (choicesFor === null) return;
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setChoicesFor(null); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [choicesFor]);

  // ── Bulk topic popover ─────────────────────────────────────────
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTopic, setBulkTopic] = useState("");
  const [bulkFrom, setBulkFrom] = useState(1);
  const [bulkTo, setBulkTo] = useState(totalItems);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const bulkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bulkOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (bulkRef.current && !bulkRef.current.contains(e.target as Node)) {
        setBulkOpen(false);
        setBulkError(null);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [bulkOpen]);

  function applyBulkTopic() {
    setBulkError(null);
    if (!bulkTopic.trim()) { setBulkError("Topic name is required."); return; }
    const from = Math.round(bulkFrom);
    const to = Math.round(bulkTo);
    if (from < 1 || to > totalItems || from > to) {
      setBulkError(`Range must be 1–${totalItems} with From ≤ To.`);
      return;
    }
    setRows((rs) =>
      rs.map((r) => r.number >= from && r.number <= to ? { ...r, topic: bulkTopic.trim() } : r)
    );
    setDirty(true);
    setBulkOpen(false);
    setBulkTopic("");
    setBulkFrom(1);
    setBulkTo(totalItems);
  }

  // ── Drag reorder ───────────────────────────────────────────────
  const dragIdxRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // ── Pagination ─────────────────────────────────────────────────
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(0);
  const pageCount = Math.ceil(totalItems / PAGE_SIZE);
  const pageRows = useMemo(
    () => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [rows, page]
  );
  const completeCount = rows.filter(isComplete).length;

  // ── Misc state ─────────────────────────────────────────────────
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // ── Helpers ────────────────────────────────────────────────────
  function update(globalIdx: number, patch: Partial<Q>) {
    setDirty(true);
    setRows((rs) => rs.map((r, i) => (i === globalIdx ? { ...r, ...patch } : r)));
  }

  function duplicateRow(num: number) {
    const src = rows.find((r) => r.number === num);
    if (!src) { setMenuFor(null); return; }
    const nextBlank = rows.find((r) => r.number > num && !isComplete(r));
    if (nextBlank) {
      setRows((rs) => rs.map((r) => r.number === nextBlank.number ? { ...src, number: r.number } : r));
      setDirty(true);
    }
    setMenuFor(null);
  }

  function clearRow(num: number) {
    setRows((rs) => rs.map((r) => r.number === num ? blankQuestion(num) : r));
    setDirty(true);
    setMenuFor(null);
  }

  function fillBlanks() {
    setRows((rs) =>
      rs.map((r) => ({
        ...r,
        prompt:  r.prompt  || `Sample question ${r.number}`,
        choiceA: r.choiceA || "Option A",
        choiceB: r.choiceB || "Option B",
        choiceC: r.choiceC || "Option C",
        choiceD: r.choiceD || "Option D",
        choiceE: r.choiceE || "Option E",
      }))
    );
    setDirty(true);
  }

  // ── Drag handlers ──────────────────────────────────────────────
  function onDragStart(pageRowIdx: number) {
    dragIdxRef.current = page * PAGE_SIZE + pageRowIdx;
  }
  function onDragOver(e: React.DragEvent, pageRowIdx: number) {
    e.preventDefault();
    setDragOverIdx(pageRowIdx);
  }
  function onDrop(e: React.DragEvent, pageRowIdx: number) {
    e.preventDefault();
    setDragOverIdx(null);
    const srcGlobal = dragIdxRef.current;
    if (srcGlobal === null) return;
    const tgtGlobal = page * PAGE_SIZE + pageRowIdx;
    dragIdxRef.current = null;
    if (srcGlobal === tgtGlobal) return;
    setDirty(true);
    setRows((rs) => {
      const arr = [...rs];
      const [removed] = arr.splice(srcGlobal, 1);
      arr.splice(tgtGlobal, 0, removed);
      return arr.map((r, i) => ({ ...r, number: i + 1 }));
    });
  }

  // ── Save ───────────────────────────────────────────────────────
  async function save() {
    setError(null);
    const incomplete = rows.find((r) => !isComplete(r));
    if (incomplete) {
      setError(
        `Question ${incomplete.number} is incomplete — prompt and all choices A–E are required. Use ⋯ → Edit choices to fill them in.`
      );
      return;
    }
    setDirty(false);
    setPending(true);
    const res = await fetch(`/api/exams/${examId}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questions: rows.map((r) => ({ ...r, topic: r.topic.trim() || undefined })),
      }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to save questions.");
      setDirty(true);
      return;
    }
    router.refresh();
  }

  // ── Render ─────────────────────────────────────────────────────
  // Grid: drag(20px) | #(44px) | prompt(1fr) | answer(108px) | topic(120px) | menu(20px)
  const GRID = "20px 44px 1fr 108px 120px 20px";

  return (
    <div className="space-y-3">

      {/* ── Toolbar ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap text-sm">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${completeCount === totalItems ? "bg-green-500" : "bg-amber-400"}`} />
            <span className="text-slate-500">{completeCount}/{totalItems} complete</span>
          </div>
          {dirty && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-medium">
              Unsaved changes
            </span>
          )}
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <span className="text-slate-400 text-xs">Page:</span>
              {Array.from({ length: pageCount }, (_, i) => {
                const start = i * PAGE_SIZE + 1;
                const end = Math.min((i + 1) * PAGE_SIZE, totalItems);
                const allDone = rows.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE).every(isComplete);
                return (
                  <button
                    key={i}
                    onClick={() => setPage(i)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      i === page
                        ? "bg-slate-900 text-white"
                        : allDone
                        ? "bg-green-100 text-green-800 hover:bg-green-200"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {start}–{end}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2 flex-wrap">
            {process.env.NODE_ENV !== "production" && (
              <Button variant="ghost" size="sm" onClick={fillBlanks}>Fill blanks (dev)</Button>
            )}

            {/* Bulk Topic Assign popover */}
            <div className="relative" ref={bulkRef}>
              <button
                type="button"
                onClick={() => { setBulkOpen((v) => !v); setBulkError(null); }}
                className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                    d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                Assign Topic Range
              </button>

              {bulkOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-dropdown border border-slate-100 z-30 p-4 space-y-3">
                  <p className="text-sm font-semibold text-slate-800">Assign Topic Range</p>
                  {bulkError && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{bulkError}</p>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Topic Name</label>
                    <input
                      type="text"
                      value={bulkTopic}
                      onChange={(e) => { setBulkTopic(e.target.value); setBulkError(null); }}
                      placeholder="e.g. Auditing Standards"
                      autoFocus
                      className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">From Item</label>
                      <input
                        type="number" min={1} max={totalItems} value={bulkFrom}
                        onChange={(e) => { setBulkFrom(Number(e.target.value)); setBulkError(null); }}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">To Item</label>
                      <input
                        type="number" min={1} max={totalItems} value={bulkTo}
                        onChange={(e) => { setBulkTo(Number(e.target.value)); setBulkError(null); }}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={applyBulkTopic}
                      className="flex-1 rounded-lg bg-indigo-600 text-white text-sm font-medium py-1.5 hover:bg-indigo-700 transition-colors"
                    >
                      Apply Topic Range
                    </button>
                    <button
                      type="button"
                      onClick={() => { setBulkOpen(false); setBulkError(null); }}
                      className="px-3 py-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <Button onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Save all questions"}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</p>
      )}

      {/* ── Question table ────────────────────────────────────── */}
      <div ref={tableRef} className="rounded-xl bg-white shadow-card overflow-hidden">

        {/* Column header */}
        <div
          className="hidden md:grid items-center gap-x-2 px-3 py-2 bg-slate-50 border-b border-slate-100 text-[10px] font-semibold text-slate-400 uppercase tracking-wider select-none"
          style={{ gridTemplateColumns: GRID }}
        >
          <div />
          <div>#</div>
          <div>Question</div>
          <div>Answer</div>
          <div>Topic</div>
          <div />
        </div>

        {/* Rows */}
        {pageRows.map((q, pageRowIdx) => {
          const globalIdx = page * PAGE_SIZE + pageRowIdx;
          const complete = isComplete(q);
          const isDragTarget = dragOverIdx === pageRowIdx;
          const isMenuOpen = menuFor === q.number;
          const isFocused = focusedRow === globalIdx;
          const hasContent = q.prompt.trim().length > 0;

          return (
            <div
              key={q.number}
              className={`group border-b border-slate-50 last:border-0 transition-colors ${
                isDragTarget ? "bg-indigo-50/70 border-indigo-200" : "hover:bg-slate-50/40"
              }`}
              draggable={!readOnly}
              onDragStart={() => onDragStart(pageRowIdx)}
              onDragOver={(e) => onDragOver(e, pageRowIdx)}
              onDrop={(e) => onDrop(e, pageRowIdx)}
              onDragEnd={() => { setDragOverIdx(null); dragIdxRef.current = null; }}
              onClick={() => { if (!readOnly) setFocusedRow(globalIdx); }}
            >
              <div
                className="grid items-center gap-x-2 px-3 py-1.5"
                style={{ gridTemplateColumns: GRID }}
              >
                {/* Drag handle — hover-reveal */}
                {!readOnly ? (
                  <div className="flex items-center justify-center text-transparent group-hover:text-slate-300 cursor-grab active:cursor-grabbing transition-colors">
                    <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                      <circle cx="3" cy="2.5"  r="1.1" />
                      <circle cx="9" cy="2.5"  r="1.1" />
                      <circle cx="3" cy="7"    r="1.1" />
                      <circle cx="9" cy="7"    r="1.1" />
                      <circle cx="3" cy="11.5" r="1.1" />
                      <circle cx="9" cy="11.5" r="1.1" />
                    </svg>
                  </div>
                ) : <div />}

                {/* # + status dot */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${complete ? "bg-green-500" : "bg-amber-400"}`} />
                  <span className="text-xs font-mono text-slate-500 tabular-nums">{q.number}</span>
                </div>

                {/* Question prompt */}
                <input
                  type="text"
                  value={q.prompt}
                  disabled={readOnly}
                  onChange={(e) => update(globalIdx, { prompt: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Question prompt…"
                  className="flex-1 min-w-0 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 placeholder:text-slate-300 text-slate-800 disabled:text-slate-700 cursor-text"
                />

                {/* Answer column — collapsed at rest, expanded on focus */}
                <div onClick={(e) => e.stopPropagation()}>
                  {isFocused ? (
                    <div className="flex items-center gap-0.5">
                      {CHOICES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          disabled={readOnly}
                          onClick={() => update(globalIdx, { correctChoice: c })}
                          className={`w-5 h-5 rounded text-[10px] font-bold transition-colors ${
                            q.correctChoice === c
                              ? "bg-green-500 text-white shadow-sm"
                              : "bg-slate-100 text-slate-400 hover:bg-slate-200 disabled:cursor-default"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center">
                      {hasContent ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded text-[10px] font-bold bg-indigo-600 text-white">
                          {q.correctChoice}
                        </span>
                      ) : (
                        <span className="text-slate-200 text-xs">—</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Topic — quiet at rest, visible on hover/focus */}
                <input
                  type="text"
                  value={q.topic}
                  disabled={readOnly}
                  onChange={(e) => update(globalIdx, { topic: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Topic…"
                  className="text-xs bg-transparent border-none outline-none focus:ring-0 p-0 min-w-0 text-slate-300 group-hover:text-slate-500 focus:text-slate-600 placeholder:text-transparent group-hover:placeholder:text-slate-300 focus:placeholder:text-slate-300 transition-colors cursor-text"
                />

                {/* ⋯ overflow menu — hover-reveal */}
                {!readOnly ? (
                  <div className="relative flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setMenuFor(isMenuOpen ? null : q.number)}
                      className="flex items-center justify-center w-6 h-6 rounded text-slate-300 hover:text-slate-600 hover:bg-slate-100 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="12" cy="5"  r="1.5" />
                        <circle cx="12" cy="12" r="1.5" />
                        <circle cx="12" cy="19" r="1.5" />
                      </svg>
                    </button>
                    {isMenuOpen && (
                      <div
                        ref={menuRef}
                        className="absolute right-0 top-full mt-1 w-36 bg-white rounded-lg shadow-dropdown border border-slate-100 z-20 py-1"
                      >
                        <button
                          type="button"
                          onClick={() => { setChoicesFor(q.number); setMenuFor(null); }}
                          className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 text-left transition-colors"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5" />
                            <path d="M17.586 3.586a2 2 0 112.828 2.828L12 15l-4 1 1-4 8.586-8.414z" />
                          </svg>
                          Edit choices
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateRow(q.number)}
                          className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 text-left transition-colors"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <rect x="9" y="9" width="13" height="13" rx="2" />
                            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                          </svg>
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => clearRow(q.number)}
                          className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 text-left transition-colors"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                          </svg>
                          Clear row
                        </button>
                      </div>
                    )}
                  </div>
                ) : <div />}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Edit Choices modal ──────────────────────────────────── */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
          onClick={(e) => { if (e.target === e.currentTarget) setChoicesFor(null); }}
        >
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Edit Choices</h3>
                <p className="text-xs text-slate-400 mt-0.5">Question {editingRow.number}</p>
              </div>
              <button
                type="button"
                onClick={() => setChoicesFor(null)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-4 space-y-2">
              {CHOICES.map((c, i) => {
                const globalIdx = editingRow.number - 1;
                const isCorrect = editingRow.correctChoice === c;
                return (
                  <div
                    key={c}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors ${
                      isCorrect ? "border-green-200 bg-green-50" : "border-slate-100 hover:border-slate-200"
                    }`}
                  >
                    <span className={`flex items-center justify-center w-5 h-5 rounded text-[11px] font-bold shrink-0 ${
                      isCorrect ? "bg-green-500 text-white" : "bg-slate-100 text-slate-400"
                    }`}>
                      {c}
                    </span>
                    <input
                      type="text"
                      value={editingRow[`choice${c}` as `choice${Choice}`]}
                      // eslint-disable-next-line jsx-a11y/no-autofocus
                      autoFocus={i === 0}
                      disabled={readOnly}
                      onChange={(e) => update(globalIdx, { [`choice${c}`]: e.target.value } as Partial<Q>)}
                      placeholder={`Choice ${c}…`}
                      className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 placeholder:text-slate-300 text-slate-800"
                    />
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setChoicesFor(null)}
                className="rounded-lg bg-indigo-600 text-white text-sm font-medium px-5 py-2 hover:bg-indigo-700 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify QuestionsEditor behaviour**

Navigate to `http://localhost:3000/faculty/exams/{any-draft-exam-id}/questions`.

Expected:
- Each row at rest shows only the selected answer letter as an indigo filled pill (e.g. `C`). Empty rows show `—` in slate-200.
- Drag handle dots are invisible at rest; become slate-300 on row hover.
- ⋯ menu icon is invisible at rest; appears on row hover.
- Topic text is invisible at rest; becomes slate-500 on row hover.
- Clicking any row expands the answer column to show all 5 A–E pills.
- Clicking a different row collapses the previous row and expands the new one.
- Clicking outside the table collapses the focused row.
- The "Correct Text" column no longer exists — the grid has 6 columns not 7.
- ⋯ → Edit choices still opens the modal with all 5 choice inputs.
- Saving still works (POST to `/api/exams/{id}/questions`).

- [ ] **Step 3: Commit**

```bash
git add src/app/\(faculty\)/faculty/exams/\[examId\]/questions/QuestionsEditor.tsx
git commit -m "feat: QuestionsEditor row-collapse — single letter at rest, A-E on focus, hover-reveal chrome"
```

---

## Task 3: SubmitConfirmModal + FeedbackForm auto-reset

**Files:**
- Create: `src/components/SubmitConfirmModal.tsx`
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx`
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx`

- [ ] **Step 1: Create SubmitConfirmModal.tsx**

```tsx
// src/components/SubmitConfirmModal.tsx
"use client";
import { Button } from "@/components/ui/Button";

interface Props {
  open: boolean;
  blankCount: number;
  totalItems: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SubmitConfirmModal({ open, blankCount, totalItems, onConfirm, onCancel }: Props) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
        <div className="px-6 py-5">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50">
              <svg className="w-5 h-5 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-slate-900">Submit &amp; Score</h3>
              <p className="text-sm text-slate-500 mt-1">Scoring is final and cannot be undone.</p>
              {blankCount > 0 && (
                <p className="mt-3 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {blankCount} of {totalItems} answer{blankCount !== 1 ? "s" : ""} left blank — blank answers score 0.
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="px-6 pb-5 flex items-center gap-3 justify-end border-t border-slate-50 pt-4">
          <Button variant="ghost" onClick={onCancel}>Go back</Button>
          <Button onClick={onConfirm}>Submit &amp; Score</Button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Update AnswerGrid.tsx — replace confirm() with SubmitConfirmModal**

Replace the entire file with:

```tsx
// src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { SubmitConfirmModal } from "@/components/SubmitConfirmModal";

type Choice = "A" | "B" | "C" | "D" | "E";
type Cell = { questionId: string; number: number; chosen: Choice | null };
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

export function AnswerGrid({
  attemptId, submitted, score, percent, passed, initial,
}: {
  attemptId: string;
  submitted: boolean;
  score: number | null;
  percent: number | null;
  passed: boolean | null;
  initial: Cell[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Cell[]>(initial);
  const [active, setActive] = useState<number | null>(null);
  const [pending, setPending] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const blankCount = rows.filter((r) => r.chosen === null).length;

  function pick(idx: number, c: Cell["chosen"]) {
    if (submitted) return;
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, chosen: c } : r)));
  }

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (submitted) return;
      if (active === null) return;
      const key = e.key.toUpperCase();
      if (CHOICES.includes(key as Choice)) {
        e.preventDefault();
        pick(active, key as Choice);
        if (active < rows.length - 1) setActive(active + 1);
        return;
      }
      if (key === "BACKSPACE" || key === "DELETE") {
        e.preventDefault();
        pick(active, null);
        return;
      }
      if (key === "ARROWDOWN" || key === "ARROWRIGHT") {
        e.preventDefault();
        setActive(Math.min(rows.length - 1, active + 1));
        return;
      }
      if (key === "ARROWUP" || key === "ARROWLEFT") {
        e.preventDefault();
        setActive(Math.max(0, active - 1));
        return;
      }
    },
    [active, rows.length, submitted]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener("keydown", handleKeyDown);
    return () => el.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  async function saveDraft() {
    setPending("save");
    setError(null);
    const res = await fetch(`/api/attempts/${attemptId}/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: rows.map((r) => ({ questionId: r.questionId, chosen: r.chosen })) }),
    });
    setPending(null);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Save failed");
      return;
    }
    setSavedAt(new Date().toLocaleTimeString());
  }

  async function doSubmit() {
    setConfirmOpen(false);
    setPending("submit");
    setError(null);
    const put = await fetch(`/api/attempts/${attemptId}/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: rows.map((r) => ({ questionId: r.questionId, chosen: r.chosen })) }),
    });
    if (!put.ok) {
      const d = await put.json().catch(() => ({}));
      setError(d.error ?? "Save failed");
      setPending(null);
      return;
    }
    const sub = await fetch(`/api/attempts/${attemptId}/submit`, { method: "POST" });
    setPending(null);
    if (!sub.ok) {
      const d = await sub.json().catch(() => ({}));
      setError(d.error ?? "Submit failed");
      return;
    }
    router.refresh();
  }

  return (
    <>
      <SubmitConfirmModal
        open={confirmOpen}
        blankCount={blankCount}
        totalItems={initial.length}
        onConfirm={doSubmit}
        onCancel={() => setConfirmOpen(false)}
      />

      <div
        ref={containerRef}
        tabIndex={-1}
        className="space-y-4 outline-none"
        onFocus={() => { if (active === null && !submitted) setActive(0); }}
      >
        {submitted && (
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">Result</div>
            <div className="text-2xl font-semibold">
              {score}{" "}
              <span className="text-slate-400 text-lg">/ {initial.length}</span>
              <span className="ml-3 text-base font-normal">{percent?.toFixed(1)}%</span>
              <span className={`ml-3 text-base font-medium ${passed ? "text-green-700" : "text-red-700"}`}>
                {passed ? "PASSED" : "FAILED"}
              </span>
            </div>
          </div>
        )}

        {!submitted && blankCount > 0 && (
          <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
            {blankCount} blank answer{blankCount > 1 ? "s" : ""} · Tip: click a row then press A–E to type answers fast.
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {rows.map((r, idx) => (
            <div
              key={r.questionId}
              onClick={() => !submitted && setActive(idx)}
              className={`flex items-center gap-2 rounded border px-3 py-2 text-sm cursor-pointer transition-colors ${
                active === idx && !submitted
                  ? "border-blue-400 bg-blue-50"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <span className="w-8 font-medium shrink-0">#{r.number}</span>
              {CHOICES.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={submitted}
                  onClick={(e) => { e.stopPropagation(); pick(idx, c); if (idx < rows.length - 1) setActive(idx + 1); }}
                  className={`w-8 h-8 rounded-full border text-xs font-medium transition-colors
                    ${r.chosen === c
                      ? "bg-slate-900 text-white border-slate-900"
                      : "border-slate-300 text-slate-700 hover:bg-slate-100"}
                    disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  {c}
                </button>
              ))}
              <button
                type="button"
                disabled={submitted}
                onClick={(e) => { e.stopPropagation(); pick(idx, null); }}
                className="ml-1 text-xs text-slate-400 hover:text-slate-600 disabled:opacity-40"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        {!submitted && (
          <div className="flex items-center gap-3 flex-wrap">
            <Button variant="secondary" onClick={saveDraft} disabled={pending !== null}>
              {pending === "save" ? "Saving…" : "Save draft"}
            </Button>
            <Button onClick={() => setConfirmOpen(true)} disabled={pending !== null}>
              {pending === "submit" ? "Submitting…" : "Submit & score"}
            </Button>
            {savedAt && <span className="text-xs text-slate-500">Saved at {savedAt}</span>}
            {error && <span className="text-sm text-red-600">{error}</span>}
          </div>
        )}
      </div>
    </>
  );
}
```

- [ ] **Step 3: Update FeedbackForm.tsx — add 3 s auto-reset for saved state**

The `saved` state already exists and shows "Saved — student can now view this." Add a `useEffect` that resets it after 3 000 ms. Add the single `useEffect` below the existing `useState` declarations:

```tsx
// src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx
"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";

type Props = {
  attemptId: string;
  initial: {
    remarks?: string | null;
    recommendations?: string | null;
    remediation?: string | null;
  } | null;
};

export function FeedbackForm({ attemptId, initial }: Props) {
  const [remarks, setRemarks] = useState(initial?.remarks ?? "");
  const [recommendations, setRecommendations] = useState(initial?.recommendations ?? "");
  const [remediation, setRemediation] = useState(initial?.remediation ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Auto-reset the "Saved" confirmation after 3 seconds
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 3000);
    return () => clearTimeout(t);
  }, [saved]);

  async function save() {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await fetch(`/api/attempts/${attemptId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remarks: remarks || undefined,
          recommendations: recommendations || undefined,
          remediation: remediation || undefined,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setSaved(true);
    } catch {
      setError("Failed to save feedback.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="fb-remarks">Remarks</Label>
        <textarea
          id="fb-remarks"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Overall observations…"
        />
      </div>
      <div>
        <Label htmlFor="fb-recommendations">Recommendations</Label>
        <textarea
          id="fb-recommendations"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={recommendations}
          onChange={(e) => setRecommendations(e.target.value)}
          placeholder="Suggested next steps…"
        />
      </div>
      <div>
        <Label htmlFor="fb-remediation">Remediation Notes</Label>
        <textarea
          id="fb-remediation"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={remediation}
          onChange={(e) => setRemediation(e.target.value)}
          placeholder="Specific topics to revisit…"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save feedback"}
        </Button>
        {saved && (
          <span className="text-sm text-green-600 transition-opacity">
            Saved — student can now view this.
          </span>
        )}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify interaction feedback**

Navigate to a submitted attempt page (`/faculty/attempts/{id}`).

Expected:
- Clicking "Submit & score" in the AnswerGrid opens the `SubmitConfirmModal` — no browser `confirm()` dialog appears.
- If blanks exist, the amber warning shows blank count.
- "Go back" closes the modal without submitting.
- "Submit & Score" proceeds with the PUT + POST sequence.
- On the FeedbackForm, saving shows "Saved — student can now view this." which disappears automatically after 3 seconds.

- [ ] **Step 5: Commit**

```bash
git add src/components/SubmitConfirmModal.tsx \
        src/app/\(faculty\)/faculty/attempts/\[attemptId\]/AnswerGrid.tsx \
        src/app/\(faculty\)/faculty/attempts/\[attemptId\]/FeedbackForm.tsx
git commit -m "feat: replace confirm() with SubmitConfirmModal, add FeedbackForm 3s auto-reset"
```

---

## Task 4: Visual Hierarchy Standardisation

**Files:**
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx`

- [ ] **Step 1: Update attempts/[attemptId]/page.tsx — breadcrumb + page-title**

Replace the entire file with:

```tsx
// src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { AnswerGrid } from "./AnswerGrid";
import { FeedbackForm } from "./FeedbackForm";

type Choice = "A" | "B" | "C" | "D" | "E";

export default async function AttemptPage({ params }: { params: { attemptId: string } }) {
  const user = (await getCurrentUser())!;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: true, questions: { orderBy: { number: "asc" } } } },
      student: true,
      answers: true,
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const answerByQuestion = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const grid = attempt.exam.questions.map((q) => ({
    questionId: q.id,
    number: q.number,
    chosen: (answerByQuestion.get(q.id)?.chosen ?? null) as Choice | null,
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${attempt.examId}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {attempt.exam.title}
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${attempt.examId}/roster`} className="text-slate-400 hover:text-slate-600 transition-colors">
          Roster
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">
          {attempt.student.lastName}, {attempt.student.firstName}
        </span>
      </div>

      <div>
        <h1 className="page-title">{attempt.exam.title}</h1>
        <p className="body-text mt-1">
          {attempt.student.studentNumber} · {attempt.student.lastName},{" "}
          {attempt.student.firstName}
        </p>
      </div>

      <AnswerGrid
        attemptId={attempt.id}
        submitted={attempt.status === "SUBMITTED"}
        score={attempt.score}
        percent={attempt.percent}
        passed={attempt.passed}
        initial={grid}
      />

      {attempt.status === "SUBMITTED" && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Faculty Feedback</h2>
            <p className="text-xs text-slate-500">
              {attempt.feedback
                ? "Update your feedback below — the student can see it immediately."
                : "Add feedback for this student — they will be notified when you save."}
            </p>
          </CardHeader>
          <CardBody>
            <FeedbackForm attemptId={attempt.id} initial={attempt.feedback ?? null} />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Update roster/page.tsx — breadcrumb + page-title**

Replace the `<Link>` back-link and headings section (lines 61–80 of the current file). Replace the entire return block:

```tsx
// src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { RosterTable } from "./RosterTable";

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";
type AttemptStatus = "IN_PROGRESS" | "SUBMITTED";

export default async function RosterPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      questions: {
        orderBy: { number: "asc" },
        select: { id: true, number: true },
      },
      class: {
        include: {
          enrollments: { include: { student: { include: { user: true } } } },
        },
      },
      attempts: {
        include: {
          answers: { select: { questionId: true, chosen: true } },
        },
      },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const attemptByStudent = new Map(exam.attempts.map((a) => [a.studentId, a]));
  const rows = exam.class.enrollments.map((e) => {
    const a = attemptByStudent.get(e.student.id) ?? null;
    return {
      studentId: e.student.id,
      studentNumber: e.student.studentNumber,
      firstName: e.student.firstName,
      lastName: e.student.lastName,
      attempt: a
        ? {
            id: a.id,
            status: a.status as AttemptStatus,
            score: a.score,
            percent: a.percent,
            passed: a.passed,
            answers: a.answers.map((ans) => ({
              questionId: ans.questionId,
              chosen: ans.chosen,
            })),
          }
        : null,
    };
  });

  const submittedCount = exam.attempts.filter((a) => a.status === "SUBMITTED").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/classes/${exam.classId}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {exam.class.name}
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${exam.id}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {exam.title}
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">Roster</span>
      </div>

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">Roster &amp; Answer Entry</h1>
          <p className="body-text mt-1">
            {exam.class.enrollments.length} students · {exam.totalItems} questions · pass at {exam.passingPercent}%
          </p>
        </div>
        <div className="text-right text-sm text-slate-500">
          <div className="font-semibold text-slate-900 text-lg">{submittedCount}/{exam.class.enrollments.length}</div>
          <div>scored</div>
        </div>
      </div>

      {exam.status === "DRAFT" && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-4 py-2.5">
          This exam is still a <strong>DRAFT</strong>. Publish it first before encoding student answers.
        </p>
      )}

      {exam.class.enrollments.length === 0 ? (
        <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-4 py-2.5">
          No students enrolled yet.{" "}
          <Link href={`/faculty/classes/${exam.classId}`} className="underline hover:text-slate-800">
            Go to the class page
          </Link>{" "}
          to add students.
        </p>
      ) : (
        <RosterTable
          examId={exam.id}
          examStatus={exam.status as Status}
          passingPercent={exam.passingPercent}
          totalItems={exam.totalItems}
          questions={exam.questions}
          rows={rows}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verify visual hierarchy**

- Navigate to `/faculty/exams/{id}/roster` — heading now uses `page-title` class, breadcrumb shows `Classes / {class-name} / {exam-title} / Roster`.
- Navigate to `/faculty/attempts/{id}` — heading now uses `page-title`, breadcrumb shows full chain to the student name.
- Navigate to `/faculty/classes/{id}` — exam status badges are now `<Badge>` components (indigo/green/slate chip depending on status), not raw inline className strings.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/attempts/\[attemptId\]/page.tsx \
        src/app/\(faculty\)/faculty/exams/\[examId\]/roster/page.tsx
git commit -m "fix: standardise page-title, breadcrumb, body-text on attempt and roster pages"
```

---

## Task 5: Build Verification

**Files:** None modified — verification only.

- [ ] **Step 1: TypeScript check**

```bash
cd K:\Capstone-Project\auditly-project
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 2: Production build**

```bash
npm run build
```

Expected: exits with `✓ Compiled successfully` (or equivalent). No type errors, no missing module errors.

- [ ] **Step 3: Smoke test the four changed workflows**

1. **Class detail** → `/faculty/classes/{id}` — roster visible immediately, "Add Student" button in card header, modal opens/closes, student added successfully.
2. **Questions editor** → `/faculty/exams/{id}/questions` — rows quiet at rest, click to expand A–E, hover reveals drag + ⋯.
3. **Answer encoding** → `/faculty/attempts/{id}` — "Submit & score" opens modal not browser dialog, breadcrumb correct, heading is `page-title`.
4. **Roster** → `/faculty/exams/{id}/roster` — breadcrumb correct, heading is `page-title`.

- [ ] **Step 4: Commit build verification**

```bash
git add -A
git commit -m "chore: verify Slice 4 build passes — operational calm UX refinement complete"
```

---

## Self-Review

**Spec coverage:**
- ✅ Section 1 (AddStudentModal): Tasks 1 covers creation, form update, page update
- ✅ Section 2 (QE row collapse): Task 2 covers focusedRow, collapsed letter, expanded A–E, hover-reveal drag + ⋯ + topic, removes Correct Text column, grid updated to 6 columns
- ✅ Section 3 (Interaction feedback): Task 3 covers SubmitConfirmModal, AnswerGrid confirm() replacement, FeedbackForm 3s auto-reset
- ✅ Section 4 (Visual hierarchy): Task 4 covers attempt page, roster page, Badge on class detail exam list (in Task 1 Step 3)

**Placeholder scan:** No TBDs. All code blocks are complete.

**Type consistency:**
- `AddStudentModal` calls `handleSuccess(name: string)` → `AddStudentForm.onSuccess?: (name: string) => void` ✅
- `SubmitConfirmModal` props: `open`, `blankCount`, `totalItems`, `onConfirm`, `onCancel` — all used by `AnswerGrid` ✅
- `QuestionsEditor` `focusedRow: number | null` compared to `globalIdx: number` ✅
- `Badge` `variant` type `"draft" | "published" | "closed"` matches `statusVariant` map values ✅
