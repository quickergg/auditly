# Result Publishing Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a faculty-controlled result publishing gate so students only see scores and assessments after the faculty explicitly clicks "Publish Results," with all students gaining access simultaneously.

**Architecture:** An `resultsPublished` boolean flag on the `Exam` model gates all student-facing result views. A new `POST /api/exams/[id]/publish` route atomically sets the flag and batch-notifies students using a pre-publish snapshot of submitted attempts. Grading and publishing are entirely separate operations — the submit route loses its student notification, and the publish route is the single moment of truth.

**Tech Stack:** Next.js 14 App Router, Prisma 5/SQLite, Zod, existing `requireRole` RBAC, existing `Notification` model, Vitest (existing test runner).

---

## File Map

| File | Action |
|---|---|
| `prisma/schema.prisma` | Modify — add 3 fields to Exam + named relation on FacultyProfile |
| `prisma/migrations/…` | Create — auto-generated migration |
| `src/app/api/exams/[id]/publish/route.ts` | **Create** — publish route |
| `src/app/api/attempts/[id]/submit/route.ts` | Modify — remove RESULT_RELEASED notification; add regrading guard |
| `src/app/api/student/attempts/route.ts` | Modify — include `resultsPublished` in response |
| `src/app/api/student/attempts/[id]/route.ts` | Modify — pending gate; zero-leakage pending response |
| `src/components/PublishResultsButton.tsx` | **Create** — client confirm dialog + fetch |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify — add `publishedBy` to query; insert status banner |
| `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx` | **Create** — faculty preview of student result |
| `src/app/(student)/student/exams/[attemptId]/page.tsx` | Modify — pending placeholder when not published |
| `src/app/(student)/student/exams/page.tsx` | Modify — Pending Release badge; no score |
| `src/app/(student)/student/exams/ExamsClient.tsx` | Modify — add `resultsPublished` to Attempt type; update card |
| `src/app/(student)/student/page.tsx` | Modify — stats from published only; pending count notice |

---

## Task 1: Prisma schema — add resultsPublished fields

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add three fields to the Exam model**

Open `prisma/schema.prisma`. Find the `model Exam` block. After the `createdAt` field and before the relations (`questions`, `attempts`, `omrUploads`), add:

```prisma
  resultsPublished   Boolean        @default(false)
  resultsPublishedAt DateTime?
  publishedById      String?
  publishedBy        FacultyProfile? @relation("publishedExams", fields: [publishedById], references: [id])
```

- [ ] **Step 2: Add back-reference to FacultyProfile**

Find the `model FacultyProfile` block. After the `omrUploads OmrUpload[]` line, add:

```prisma
  publishedExams  Exam[]  @relation("publishedExams")
```

- [ ] **Step 3: Run the migration**

Stop the dev server first (Windows DLL locking prevents `prisma generate` while the server is running).

```bash
cd K:\Capstone-Project\auditly-project
npx prisma migrate dev --name add_results_published
```

Expected output: `Your database is now in sync with your schema.`

- [ ] **Step 4: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(schema): add resultsPublished, resultsPublishedAt, publishedById to Exam"
```

---

## Task 2: Publish API route — POST /api/exams/[id]/publish

**Files:**
- Create: `src/app/api/exams/[id]/publish/route.ts`

Context: This route is the single action that makes results visible to students. It uses three helper functions in strict order: (1) snapshot submitted attempts BEFORE the state change, (2) atomic optimistic-lock update, (3) post-commit notification fanout using the pre-publish snapshot. The `updateMany` with `resultsPublished: false` in the where clause eliminates the check-then-act race condition — if two requests arrive simultaneously, only one will get `count: 1`.

All three outcomes return the same normalized shape:
```ts
{ ok: true, status: "published" | "already_published" | "no_submissions", publishedAt: Date | null, studentCount: number }
```

`Notification.payload` is ALWAYS `JSON.stringify(...)` — the DB column is a plain `String`.

- [ ] **Step 1: Create the route file**

Create `src/app/api/exams/[id]/publish/route.ts` with this exact content:

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

async function snapshotSubmittedAttempts(examId: string) {
  return prisma.examAttempt.findMany({
    where: { examId, status: "SUBMITTED" },
    include: { student: { include: { user: true } } },
  });
}

async function setExamPublishedState(
  examId: string,
  facultyId: string,
  now: Date
): Promise<number> {
  const { count } = await prisma.exam.updateMany({
    where: { id: examId, resultsPublished: false },
    data: { resultsPublished: true, resultsPublishedAt: now, publishedById: facultyId },
  });
  return count;
}

async function sendPublishNotifications(
  snapshot: Awaited<ReturnType<typeof snapshotSubmittedAttempts>>,
  examId: string,
  examTitle: string
): Promise<number> {
  if (snapshot.length === 0) return 0;
  await prisma.notification.createMany({
    data: snapshot.map((a) => ({
      userId: a.student.userId,
      type: "RESULTS_PUBLISHED",
      payload: JSON.stringify({ examTitle, examId, attemptId: a.id }),
    })),
  });
  return snapshot.length;
}

export async function POST(
  _req: NextRequest,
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

  const now = new Date();

  // Step 1: snapshot BEFORE state change (clean boundary for notification fanout)
  const snapshot = await snapshotSubmittedAttempts(params.id);

  // Step 2: atomic publish — optimistic lock via updateMany
  const count = await setExamPublishedState(params.id, auth.user.facultyId, now);

  if (count === 0) {
    // Race condition or client retry — idempotent response
    // sendPublishNotifications is NOT called here — no duplicate notifications
    return NextResponse.json({
      ok: true,
      status: "already_published",
      publishedAt: null,
      studentCount: 0,
    });
  }

  // Step 3: notify using pre-publish snapshot (exam is now published)
  if (snapshot.length === 0) {
    return NextResponse.json({
      ok: true,
      status: "no_submissions",
      publishedAt: now,
      studentCount: 0,
    });
  }

  let studentCount = 0;
  try {
    studentCount = await sendPublishNotifications(snapshot, params.id, exam.title);
  } catch (err) {
    console.error("[publish] notification fanout failed:", err);
    // Exam is published — notification failure is logged, not surfaced to client
  }

  return NextResponse.json({
    ok: true,
    status: "published",
    publishedAt: now,
    studentCount,
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add "src/app/api/exams/[id]/publish/route.ts"
git commit -m "feat(api): add POST /api/exams/[id]/publish with atomic optimistic-lock and fanout"
```

---

## Task 3: Modify submit route — remove notification, add regrading guard

**Files:**
- Modify: `src/app/api/attempts/[id]/submit/route.ts`

Context: The submit route currently sends a `RESULT_RELEASED` notification inside the Prisma transaction. This must be removed — grading is now silent. A new regrading guard must be added: if results are already published, regrading is forbidden (409).

- [ ] **Step 1: Add regrading guard**

In `src/app/api/attempts/[id]/submit/route.ts`, find the block that checks `if (attempt.status === "SUBMITTED") return jsonError("Already submitted", 409)`. Directly after it, add:

```ts
  if (attempt.exam.resultsPublished) {
    return jsonError("Exam results have been published — regrading is not permitted.", 409);
  }
```

The full check block (both guards together) should now read:

```ts
  if (!attempt) return jsonError("Attempt not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status === "SUBMITTED") return jsonError("Already submitted", 409);
  if (attempt.exam.resultsPublished) {
    return jsonError("Exam results have been published — regrading is not permitted.", 409);
  }
```

- [ ] **Step 2: Remove RESULT_RELEASED notification from the transaction**

Find the `prisma.$transaction([...])` call. It currently contains three things: the answer updates, the attempt update, and a `prisma.notification.create(...)` call with `type: "RESULT_RELEASED"`. Remove the entire `prisma.notification.create(...)` entry.

The transaction after the change should look like:

```ts
  await prisma.$transaction([
    ...result.marked.map((m) =>
      prisma.attemptAnswer.update({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: m.questionId } },
        data: { isCorrect: m.isCorrect },
      })
    ),
    prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        score: result.rawScore,
        percent: result.percent,
        passed: result.passed,
        status: "SUBMITTED",
        enteredAt: new Date(),
        enteredByFacultyId: auth.user.facultyId!,
      },
    }),
  ]);
```

The import for `prisma.notification` stays — it is used elsewhere. Only the `notification.create` inside this transaction is removed.

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add "src/app/api/attempts/[id]/submit/route.ts"
git commit -m "feat(api): remove RESULT_RELEASED on submit; add regrading guard after publish"
```

---

## Task 4: Student API — pending gate and resultsPublished in list

**Files:**
- Modify: `src/app/api/student/attempts/[id]/route.ts`
- Modify: `src/app/api/student/attempts/route.ts`

Context: Two student API routes need changes. The individual attempt route must return a zero-leakage pending response when results are unpublished (ownership check must precede this gate — if a student queries someone else's attempt ID, they get 403, not a pending response). The list route must include `resultsPublished` so clients can determine display state per attempt.

- [ ] **Step 1: Add pending gate to the individual attempt route**

Open `src/app/api/student/attempts/[id]/route.ts`. After the existing ownership check:
```ts
if (attempt.studentId !== auth.user.studentId) return jsonError("Forbidden", 403);
```

Add the publication gate immediately after it:

```ts
  if (attempt.status !== "SUBMITTED") return jsonError("Result not available", 403);

  if (!attempt.exam.resultsPublished) {
    return NextResponse.json({
      pending: true,
      examTitle: attempt.exam.title,
      enteredAt: attempt.enteredAt,
      // enteredAt shown intentionally — tells student when their paper was checked
      // No score, percent, passed, answers, isCorrect, topic breakdown, or feedback
    });
  }
```

Note: the existing `if (attempt.status !== "SUBMITTED") return jsonError(...)` check is already in this file at line 21. Move it up to appear directly after the ownership check (line 20) so both guards run together before the pending check. The final guard order should be:

```ts
  if (attempt.studentId !== auth.user.studentId) return jsonError("Forbidden", 403);
  if (attempt.status !== "SUBMITTED") return jsonError("Result not available", 403);
  if (!attempt.exam.resultsPublished) {
    return NextResponse.json({
      pending: true,
      examTitle: attempt.exam.title,
      enteredAt: attempt.enteredAt,
    });
  }
```

- [ ] **Step 2: Add resultsPublished to the list route response**

Open `src/app/api/student/attempts/route.ts`. In the `attempts.map(...)` inside the `return NextResponse.json(...)`, add two fields:

```ts
  return NextResponse.json({
    attempts: attempts.map((a) => ({
      id: a.id,
      examId: a.examId,
      examTitle: a.exam.title,
      className: a.exam.class.name,
      classCode: a.exam.class.code,
      facultyName: `${a.exam.class.faculty.lastName}, ${a.exam.class.faculty.firstName}`,
      score: a.score,
      totalItems: a.exam.totalItems,
      percent: a.percent,
      passed: a.passed,
      date: a.enteredAt,
      resultsPublished: a.exam.resultsPublished,       // ADD
      resultsPublishedAt: a.exam.resultsPublishedAt,   // ADD
    })),
  });
```

The `a.exam.resultsPublished` field is available automatically — all Exam scalar fields are included when using `include: { exam: ... }`.

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add "src/app/api/student/attempts/[id]/route.ts" "src/app/api/student/attempts/route.ts"
git commit -m "feat(api): gate student result on resultsPublished; add flag to attempts list"
```

---

## Task 5: Faculty results page — status banner and PublishResultsButton

**Files:**
- Create: `src/components/PublishResultsButton.tsx`
- Modify: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

Context: The faculty results page is a Server Component. The confirmation dialog requires client-side interactivity, so it lives in a separate `PublishResultsButton` client component — the same pattern used by `ImportQuestionsModal` and `QuestionsEditor` in this codebase. The results page passes `examId` and `studentCount` as props to the button. The status banner shows the publish state and (when published) the timestamp and faculty name who published.

- [ ] **Step 1: Create PublishResultsButton**

Create `src/components/PublishResultsButton.tsx`:

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

interface PublishResultsButtonProps {
  examId: string;
  studentCount: number;
}

type PublishStatus = "published" | "already_published" | "no_submissions";

export function PublishResultsButton({ examId, studentCount }: PublishResultsButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePublish() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}/publish`, { method: "POST" });
      const data = await res.json().catch(() => ({})) as { status?: PublishStatus; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to publish results. Please try again.");
        setLoading(false);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error. Please check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-sm font-medium bg-brand-600 text-white px-3 py-1.5 rounded-lg hover:bg-brand-700 transition-colors shadow-sm"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
        </svg>
        Publish Results
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl max-w-sm w-full mx-4 p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 mb-2">
              Publish Results?
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 mb-4">
              This will make exam results and assessments visible to all{" "}
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{studentCount}</span>{" "}
              students simultaneously. This action cannot be undone.
            </p>
            {error && (
              <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3">{error}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setOpen(false); setError(null); }}
                disabled={loading}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 border border-slate-200 rounded-lg disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={loading}
                className="px-4 py-2 text-sm font-medium bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50 transition-colors"
              >
                {loading ? "Publishing…" : "Confirm Publish"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Update the faculty results page Prisma query**

Open `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`. Find the `prisma.exam.findUnique` call (around line 65). Add `publishedBy` to the include:

```ts
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: {
        include: { enrollments: { include: { student: true } } },
      },
      attempts: {
        include: {
          student: true,
          answers: { include: { question: true } },
        },
        orderBy: [{ percent: "desc" }],
      },
      publishedBy: { select: { firstName: true, lastName: true } },   // ADD THIS LINE
    },
  });
```

- [ ] **Step 3: Compute firstSubmittedAttempt for the preview link**

In the computation block (after `const pending = ...`), add:

```ts
  const firstSubmittedAttempt = submitted[0] ?? null;
```

- [ ] **Step 4: Import PublishResultsButton and add the status banner**

At the top of the file, add the import:

```ts
import { PublishResultsButton } from "@/components/PublishResultsButton";
```

In the JSX, find the `{/* Header */}` section (around line 189). Insert the publication status banner **between** the `{/* Header */}` block and the `{/* Summary stats */}` block (before line 206):

```tsx
      {/* Publication status banner */}
      {!exam.resultsPublished ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-amber-800">Results Status: Unpublished</p>
            <p className="text-xs text-amber-600 mt-0.5">Students cannot view results yet.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {firstSubmittedAttempt && (
              <a
                href={`/faculty/exams/${exam.id}/preview/${firstSubmittedAttempt.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-800 border border-slate-200 bg-white px-3 py-1.5 rounded-lg transition-colors"
              >
                Preview Student Assessment ↗
              </a>
            )}
            <PublishResultsButton examId={exam.id} studentCount={total} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <p className="text-sm font-semibold text-emerald-800">
            Results published on{" "}
            {new Date(exam.resultsPublishedAt!).toLocaleDateString("en-PH", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}{" "}
            at{" "}
            {new Date(exam.resultsPublishedAt!).toLocaleTimeString("en-PH", {
              hour: "numeric",
              minute: "2-digit",
            })}
            {exam.publishedBy
              ? ` · Published by: ${exam.publishedBy.firstName} ${exam.publishedBy.lastName}`
              : ""}
          </p>
        </div>
      )}
```

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add "src/components/PublishResultsButton.tsx" "src/app/(faculty)/faculty/exams/[examId]/results/page.tsx"
git commit -m "feat(ui): add publication status banner and PublishResultsButton to faculty results page"
```

---

## Task 6: Faculty preview page

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx`

Context: Faculty need to see exactly what a student will see after publication before committing to the publish action. This page renders the same presentational components (`Card`, `AnimatedBar`, `Badge`, insight card, topic breakdown) as the student detail page, but uses faculty auth + exam ownership instead of student auth. The helper functions `buildTopicStats` and `buildInsight` are duplicated from the student detail page — they must NOT be imported from the student route (which would couple faculty and student data-fetch paths).

- [ ] **Step 1: Create the preview page**

Create `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx`:

```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { AnimatedBar } from "@/components/AnimatedBar";

// Duplicated from student detail page — do NOT import from student route.
// Faculty preview must reuse presentational components only, not student data-fetch paths.
interface TopicStat {
  topic: string;
  correct: number;
  total: number;
  percent: number;
}

function buildTopicStats(
  answers: { isCorrect: boolean; question: { topic: string | null } | null }[]
): TopicStat[] {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const t = a.question?.topic?.trim() || null;
    if (!t) continue;
    const cur = map.get(t) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(t, cur);
  }
  return Array.from(map.entries()).map(([topic, { correct, total }]) => ({
    topic,
    correct,
    total,
    percent: total > 0 ? Math.round((correct / total) * 100) : 0,
  }));
}

function buildInsight(
  topicStats: TopicStat[],
  percent: number | null,
  passed: boolean | null
): string {
  const pct = percent ?? 0;
  const strengths = topicStats.filter((t) => t.percent >= 75).sort((a, b) => b.percent - a.percent);
  const improvements = topicStats.filter((t) => t.percent < 75).sort((a, b) => a.percent - b.percent);
  if (topicStats.length === 0) {
    if (passed) return "Congratulations — you passed this exam. Keep up the excellent work!";
    if (pct >= 65) return "You are close to the passing threshold. Review the exam topics and try again.";
    return "Review the exam topics carefully. Focused preparation will improve your next result.";
  }
  const topStrengths = strengths.slice(0, 2).map((t) => t.topic);
  const topWeaknesses = improvements.slice(0, 2).map((t) => t.topic);
  if (strengths.length > 0 && improvements.length === 0)
    return `You performed strongly across all topics${topStrengths.length > 0 ? `, especially in ${topStrengths.join(" and ")}` : ""}. Excellent work!`;
  if (strengths.length === 0 && improvements.length > 0)
    return `Focus additional review time on ${topWeaknesses.join(" and ")}. Consistent practice in these areas will raise your score.`;
  if (topStrengths.length > 0 && topWeaknesses.length > 0)
    return `You performed strongly in ${topStrengths.join(" and ")}. Focus additional review time on ${topWeaknesses.join(" and ")}.`;
  return passed
    ? "Good work on this exam. Continue reinforcing your strong areas."
    : "Review your weaker topics to improve your next result.";
}

export default async function FacultyPreviewPage({
  params,
}: {
  params: { examId: string; attemptId: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "FACULTY") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.exam.id !== params.examId) notFound();
  if (attempt.exam.class.facultyId !== user.facultyId) redirect("/faculty");
  if (attempt.status !== "SUBMITTED") notFound();

  const correct = attempt.answers.filter((a) => a.isCorrect).length;
  const incorrect = attempt.answers.filter((a) => !a.isCorrect && a.chosen).length;
  const blank = attempt.answers.filter((a) => !a.chosen).length;
  const total = attempt.answers.length;

  const topicStats = buildTopicStats(attempt.answers);
  const strengths = topicStats.filter((t) => t.percent >= 75).sort((a, b) => b.percent - a.percent);
  const improvements = topicStats.filter((t) => t.percent < 75).sort((a, b) => a.percent - b.percent);
  const insight = buildInsight(topicStats, attempt.percent ?? null, attempt.passed ?? null);
  const hasTopics = topicStats.length > 0;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Faculty preview banner */}
      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
        <p className="text-sm font-semibold text-blue-800">Faculty Preview</p>
        <p className="text-xs text-blue-600 mt-0.5">
          This is exactly how the student will see their result after you publish.{" "}
          <Link
            href={`/faculty/exams/${params.examId}/results`}
            className="underline hover:text-blue-800 transition-colors"
          >
            ← Back to Results
          </Link>
        </p>
      </div>

      {/* Score hero — same as student page */}
      <div className="mb-2">
        <h1 className="page-title">{attempt.exam.title}</h1>
        <p className="body-text mt-1">
          {attempt.exam.class?.code ?? ""}
          {attempt.enteredAt
            ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`
            : ""}
        </p>
        <div className="flex items-center gap-4 mt-4">
          <span className="text-5xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
            {attempt.percent?.toFixed(1)}%
          </span>
          <Badge variant={attempt.passed ? "gold" : "danger"} dot>
            {attempt.passed ? "PASSED" : "FAILED"}
          </Badge>
        </div>
      </div>

      {/* Score breakdown */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-emerald-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-emerald-600 tabular-nums">{correct}</p>
          <p className="text-xs text-emerald-700 font-medium mt-0.5">Correct</p>
        </div>
        <div className="bg-red-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-red-500 tabular-nums">{incorrect}</p>
          <p className="text-xs text-red-600 font-medium mt-0.5">Incorrect</p>
        </div>
        <div className="bg-slate-50 dark:bg-zinc-800 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-slate-400 tabular-nums">{blank}</p>
          <p className="text-xs text-slate-500 font-medium mt-0.5">Blank</p>
        </div>
      </div>

      {/* Insight card */}
      <div className="rounded-xl bg-gradient-to-br from-navy-600 to-navy-700 dark:from-zinc-700 dark:to-zinc-800 p-5 text-white shadow-card">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
            </svg>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-white/60 mb-1">Insight</p>
            <p className="text-sm text-white/90 leading-relaxed">{insight}</p>
          </div>
        </div>
      </div>

      {/* Topic performance */}
      {hasTopics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <polyline points="20 6 9 17 4 12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <h2 className="card-title">Strength Areas</h2>
              </div>
            </CardHeader>
            <CardBody>
              {strengths.length === 0 ? (
                <p className="text-sm text-slate-400 py-2">No topics at passing level yet.</p>
              ) : (
                <div className="space-y-4">
                  {strengths.map((t, i) => (
                    <div key={t.topic}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-zinc-300 truncate pr-2">{t.topic}</span>
                        <span className="text-emerald-600 font-semibold tabular-nums shrink-0">{t.percent}%</span>
                      </div>
                      <AnimatedBar percent={t.percent} colorClass="bg-emerald-500" height="h-2" delay={i * 80} />
                      <p className="caption-text mt-1">{t.correct}/{t.total} correct</p>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h2 className="card-title">Areas for Improvement</h2>
              </div>
            </CardHeader>
            <CardBody>
              {improvements.length === 0 ? (
                <p className="text-sm text-emerald-600 font-medium py-2">All topics at passing level.</p>
              ) : (
                <div className="space-y-4">
                  {improvements.map((t, i) => (
                    <div key={t.topic}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-zinc-300 truncate pr-2">{t.topic}</span>
                        <span className={`font-semibold tabular-nums shrink-0 ${t.percent < 50 ? "text-red-500" : "text-amber-600"}`}>
                          {t.percent}%
                        </span>
                      </div>
                      <AnimatedBar
                        percent={t.percent}
                        colorClass={t.percent < 50 ? "bg-red-400" : "bg-amber-400"}
                        height="h-2"
                        delay={i * 80}
                      />
                      <p className="caption-text mt-1">{t.correct}/{t.total} correct</p>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* No-topic fallback */}
      {!hasTopics && total > 0 && (
        <Card>
          <CardHeader><h2 className="card-title">Score Breakdown</h2></CardHeader>
          <CardBody>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="text-slate-600">Score</span>
                  <span className="font-semibold tabular-nums">{attempt.percent?.toFixed(1)}%</span>
                </div>
                <AnimatedBar
                  percent={attempt.percent ?? 0}
                  colorClass={attempt.passed ? "bg-emerald-500" : "bg-brand-600"}
                  height="h-3"
                  delay={200}
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="caption-text">Passing mark:</span>
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {attempt.exam.passingPercent ?? 75}%
                </span>
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx"
git commit -m "feat(ui): add faculty preview page for student result view"
```

---

## Task 7: Student UI — exams list and detail page

**Files:**
- Modify: `src/app/(student)/student/exams/page.tsx`
- Modify: `src/app/(student)/student/exams/ExamsClient.tsx`
- Modify: `src/app/(student)/student/exams/[attemptId]/page.tsx`

Context: The student exams LIST page (`/student/exams`) must show a "Pending Release" badge (no score, no link) for graded-but-unpublished exams. The student exam DETAIL page (`/student/exams/[attemptId]`) must show a placeholder when `resultsPublished` is false — no scores, no topic breakdown, no insight card.

- [ ] **Step 1: Update ExamsClient Attempt type and card rendering**

Open `src/app/(student)/student/exams/ExamsClient.tsx`. Update the `Attempt` type to include `resultsPublished`:

```ts
type Attempt = {
  id: string;
  enteredAt: Date | null;
  passed: boolean | null;
  percent: number | null;
  score: number | null;
  exam: {
    title: string;
    totalItems: number;
    passingPercent: number;
    resultsPublished: boolean;   // ADD
    class: {
      code: string;
      faculty: {
        firstName: string;
        lastName: string;
      };
    };
  };
};
```

Then update the card inside the `filtered.map(...)` to conditionally show either the score or a "Pending Release" badge. Replace the `<CardBody>` and `<CardFooter>` with:

```tsx
              <CardBody>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                      {attempt.exam.title}
                    </p>
                    <p className="mono-label text-slate-400 mt-0.5">
                      {attempt.exam.class?.code ?? ""}
                      {attempt.enteredAt
                        ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {attempt.exam.resultsPublished ? (
                      <>
                        <span
                          className={[
                            "text-2xl font-bold tabular-nums",
                            (attempt.percent ?? 0) >= 75
                              ? "text-emerald-600"
                              : "text-red-500",
                          ].join(" ")}
                        >
                          {attempt.percent?.toFixed(1)}%
                        </span>
                        <Badge variant={attempt.passed ? "success" : "danger"} dot>
                          {attempt.passed ? "PASSED" : "FAILED"}
                        </Badge>
                      </>
                    ) : (
                      <Badge variant="neutral">Pending Release</Badge>
                    )}
                  </div>
                </div>
              </CardBody>
              <CardFooter>
                {attempt.exam.resultsPublished ? (
                  <Link
                    href={`/student/exams/${attempt.id}`}
                    className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors"
                  >
                    View Result →
                  </Link>
                ) : (
                  <p className="text-sm text-slate-400">Results pending faculty release</p>
                )}
              </CardFooter>
```

Note: `Badge variant="neutral"` — check if this variant exists in your Badge component. If not, use `variant="default"` or add a `neutral` variant. Look at `src/components/ui/Badge.tsx` to confirm available variants and use the closest slate-colored one.

- [ ] **Step 2: Update exams list page Prisma query**

Open `src/app/(student)/student/exams/page.tsx`. The Prisma query already includes `exam` via `include: { exam: { include: { class: { include: { faculty: true } } } } }`. The `resultsPublished` field is a scalar on `Exam`, so it is included automatically. No query change needed.

However, update the `Attempt` type that's passed to `ExamsClient` by ensuring it matches. The `attempts` array already includes `a.exam.resultsPublished` — just pass `attempts` directly as before. No change needed to `page.tsx` if the Prisma include already covers it.

- [ ] **Step 3: Add pending placeholder to student detail page**

Open `src/app/(student)/student/exams/[attemptId]/page.tsx`. After the existing auth and ownership checks (lines 65–77), add a publication gate:

```ts
  if (!attempt.exam.resultsPublished) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="mb-2">
          <Link
            href="/student/exams"
            className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors mb-4"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" />
            </svg>
            Back to My Exams
          </Link>
          <h1 className="page-title">{attempt.exam.title}</h1>
          <p className="body-text mt-1">
            {attempt.exam.class?.code ?? ""}
            {attempt.enteredAt
              ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}`
              : ""}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-amber-800">Results Pending Release</p>
              <p className="text-sm text-amber-700 mt-1">
                Your exam has been graded and is awaiting faculty release. Your results
                will become available once your instructor publishes them.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }
```

Add this block immediately after line 77 (`if (attempt.status !== "SUBMITTED") redirect("/student/exams")`). The rest of the file (score hero, topic breakdown, etc.) is unchanged — it only runs when `resultsPublished` is true.

- [ ] **Step 4: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(student)/student/exams/page.tsx" "src/app/(student)/student/exams/ExamsClient.tsx" "src/app/(student)/student/exams/[attemptId]/page.tsx"
git commit -m "feat(ui): add Pending Release state to student exam list and detail page"
```

---

## Task 8: Student dashboard — published-only stats

**Files:**
- Modify: `src/app/(student)/student/page.tsx`

Context: The student dashboard must split attempts by publication state. Performance metrics (pass/fail counts, overall average, score trend) must only reflect published results. The "Exams Taken" stat counts all graded attempts (published + pending). A pending count notice appears below the stat cards when any results are pending.

- [ ] **Step 1: Split attempts by publication state**

Open `src/app/(student)/student/page.tsx`. The Prisma query (line ~19) uses `include: { exam: { include: { class: true } } }`. The `resultsPublished` scalar on Exam is included automatically. No query change needed.

After `const attempts = await prisma.examAttempt.findMany(...)`, add:

```ts
  const publishedAttempts = attempts.filter((a) => a.exam.resultsPublished);
  const pendingCount = attempts.length - publishedAttempts.length;
```

Then update the derived stats to use `publishedAttempts` instead of `attempts`:

```ts
  const passCount = publishedAttempts.filter((a) => a.passed).length;
  const failCount = publishedAttempts.filter((a) => !a.passed).length;
  const overallAvg =
    publishedAttempts.length
      ? publishedAttempts.reduce((s, a) => s + (a.percent ?? 0), 0) / publishedAttempts.length
      : null;

  const latest = publishedAttempts.length
    ? publishedAttempts[publishedAttempts.length - 1]
    : null;
  const scoreTrend = publishedAttempts.slice(-10).map((a) => ({
    label: a.exam.title,
    percent: a.percent ?? 0,
    passed: a.passed ?? false,
  }));
```

Keep `attempts.length` (all graded, not just published) for the "Exams Taken" stat.

- [ ] **Step 2: Update stat card labels and add pending notice**

Find the `<StatCard>` for "Exams Taken" (the one with `metric={attempts.length.toString()}`) and update its `context` prop:

```tsx
        <StatCard
          ...
          metric={attempts.length.toString()}
          label="Exams Taken"
          context="Total graded (published + pending)"
          iconColor="navy"
        />
```

Find the Passed stat card (`metric={passCount.toString()}`) and update its context:

```tsx
        <StatCard
          ...
          metric={passCount.toString()}
          label="Passed"
          context={
            publishedAttempts.length > 0
              ? `${Math.round(passRatePct)}% pass rate (published results)`
              : "No published results yet"
          }
          iconColor="success"
        />
```

Where `passRatePct` uses `publishedAttempts.length`:
```ts
  const passRatePct =
    publishedAttempts.length > 0 ? (passCount / publishedAttempts.length) * 100 : 0;
```

- [ ] **Step 3: Add pending count notice below stat grid**

Find the stat cards grid (`<div className="grid grid-cols-2 sm:grid-cols-4 gap-3">`). Immediately after its closing `</div>`, add:

```tsx
      {pendingCount > 0 && (
        <p className="text-xs text-slate-400 text-center">
          {pendingCount} result{pendingCount !== 1 ? "s" : ""} pending faculty release — check back later.
        </p>
      )}
```

- [ ] **Step 4: Update score trend caption**

Find the score trend `<Card>` caption. Update the `caption-text` paragraph:

```tsx
            <CardHeader>
              <div>
                <h2 className="card-title">Score Trend</h2>
                <p className="caption-text mt-0.5">
                  Last {scoreTrend.length} published exams · dashed line = {attempt?.exam?.passingPercent ?? 75}% passing mark
                </p>
              </div>
            </CardHeader>
```

Look at the existing caption text (currently something like `Last {scoreTrend.length} exams · dashed line = 75% passing mark`) and add "published" before "exams".

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 6: Run tests**

```bash
npx vitest run
```

Expected: all 71 tests pass (the new code has no unit tests — the existing gemini-client tests should still pass).

- [ ] **Step 7: Commit**

```bash
git add "src/app/(student)/student/page.tsx"
git commit -m "feat(ui): split dashboard stats by publication state; add pending count notice"
```
