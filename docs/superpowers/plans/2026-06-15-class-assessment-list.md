# Class Assessment List View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/faculty/exams/[examId]/student-assessments` page that shows all enrolled students as a dense, scannable roster with their encoding state (NOT_ENCODED / ENCODED_PENDING_RELEASE / RELEASED), score, and insight badge.

**Architecture:** A Next.js server component page runs two Prisma queries (enrolled students + submitted attempts), precomputes `insightText` server-side using `buildInsight()`, and passes raw data to a `"use client"` component that owns all display logic — state derivation, badge computation, grouping, sorting, and filtering. No schema changes required.

**Tech Stack:** Next.js 14 App Router, TypeScript, Tailwind CSS, Prisma 5, Vitest, existing UI components (`Table`, `Badge`).

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `src/lib/assessment-list.ts` | Create | Pure logic: `buildInsightBadge()`, `deriveRowState()` |
| `src/lib/__tests__/assessment-list.test.ts` | Create | Vitest tests for the above |
| `src/app/(faculty)/faculty/exams/[examId]/student-assessments/page.tsx` | Create | Server component: auth, ownership, queries, insightText |
| `src/app/(faculty)/faculty/exams/[examId]/student-assessments/AssessmentListClient.tsx` | Create | Client component: all display logic, filter, table |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify | Add "View All Students →" link to header |

---

## Domain Invariants (read before implementing)

- `ExamAttempt` existing = student has been encoded. No attempt = not encoded. There is no "in progress" state.
- `resultsPublished` is a field on `Exam`, not per-attempt. The client receives it once and applies it uniformly to all rows.
- Row states are derived constants only — they MUST NOT be persisted, stored in DB, or returned in API responses.
- Ownership check MUST happen BEFORE any student or attempt query.
- Every row in the table MUST render exactly 5 `<td>` elements regardless of state.
- Grouping is computed before filtering. Filtering never triggers re-grouping or re-sorting.

---

## Task 1: Pure Logic Library + Tests

**Files:**
- Create: `src/lib/assessment-list.ts`
- Create: `src/lib/__tests__/assessment-list.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/__tests__/assessment-list.test.ts
import { describe, it, expect } from "vitest";
import { buildInsightBadge, deriveRowState } from "@/lib/assessment-list";

describe("buildInsightBadge()", () => {
  it("≥85 → Strong", () => {
    expect(buildInsightBadge(85, 75)).toBe("Strong");
    expect(buildInsightBadge(100, 75)).toBe("Strong");
    expect(buildInsightBadge(85, 85)).toBe("Strong");
  });

  it("≥passingPercent but <85 → Satisfactory", () => {
    expect(buildInsightBadge(75, 75)).toBe("Satisfactory");
    expect(buildInsightBadge(84, 75)).toBe("Satisfactory");
  });

  it("≥passingPercent-15 but <passingPercent → At Risk", () => {
    expect(buildInsightBadge(60, 75)).toBe("At Risk");  // 75-15=60, 60 >= 60
    expect(buildInsightBadge(74, 75)).toBe("At Risk");
    expect(buildInsightBadge(65, 80)).toBe("At Risk");  // 80-15=65, 65 >= 65
  });

  it("<passingPercent-15 → Needs Review", () => {
    expect(buildInsightBadge(59, 75)).toBe("Needs Review");
    expect(buildInsightBadge(0, 75)).toBe("Needs Review");
    expect(buildInsightBadge(64, 80)).toBe("Needs Review");  // 64 < 65
  });

  it("bands are mutually exclusive — first match wins", () => {
    // 85 matches '>=85' first, not '>=passingPercent'
    expect(buildInsightBadge(85, 75)).toBe("Strong");
    // 75 matches '>=passingPercent' but not '>=85'
    expect(buildInsightBadge(75, 75)).toBe("Satisfactory");
  });
});

describe("deriveRowState()", () => {
  it("no attempt → NOT_ENCODED regardless of publish state", () => {
    expect(deriveRowState(false, false)).toBe("NOT_ENCODED");
    expect(deriveRowState(false, true)).toBe("NOT_ENCODED");
  });

  it("attempt + resultsPublished false → ENCODED_PENDING_RELEASE", () => {
    expect(deriveRowState(true, false)).toBe("ENCODED_PENDING_RELEASE");
  });

  it("attempt + resultsPublished true → RELEASED", () => {
    expect(deriveRowState(true, true)).toBe("RELEASED");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```
npx vitest run src/lib/__tests__/assessment-list.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/assessment-list'`

- [ ] **Step 3: Implement the library**

```ts
// src/lib/assessment-list.ts
export type InsightBadge = "Strong" | "Satisfactory" | "At Risk" | "Needs Review";
export type RowState = "NOT_ENCODED" | "ENCODED_PENDING_RELEASE" | "RELEASED";

export function buildInsightBadge(percent: number, passingPercent: number): InsightBadge {
  if (percent >= 85) return "Strong";
  if (percent >= passingPercent) return "Satisfactory";
  if (percent >= passingPercent - 15) return "At Risk";
  return "Needs Review";
}

export function deriveRowState(hasAttempt: boolean, resultsPublished: boolean): RowState {
  if (!hasAttempt) return "NOT_ENCODED";
  if (!resultsPublished) return "ENCODED_PENDING_RELEASE";
  return "RELEASED";
}
```

- [ ] **Step 4: Run tests to verify they pass**

```
npx vitest run src/lib/__tests__/assessment-list.test.ts
```

Expected: PASS — 9 tests pass, 0 failures

- [ ] **Step 5: Run full test suite to check for regressions**

```
npx vitest run
```

Expected: All previously passing tests still pass, plus 9 new tests.

- [ ] **Step 6: Commit**

```
git add src/lib/assessment-list.ts src/lib/__tests__/assessment-list.test.ts
git commit -m "feat: add assessment-list pure logic library (buildInsightBadge, deriveRowState)"
```

---

## Task 2: Server Page

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/student-assessments/page.tsx`

**Context:** This server component authenticates the faculty user, verifies exam ownership, runs two Prisma queries, computes `insightText` per attempt, then renders `<AssessmentListClient>`. The client component does not exist yet — the import will fail until Task 3 is complete. This is expected.

`buildTopicStats()` and `buildInsight()` are copied inline from the faculty preview page. Do NOT import them from the preview page — they live in a route file that is not a shared module. The pattern of copying them is established in this codebase.

`StudentProfile` fields: `id` (used as `studentId` in `ExamAttempt`), `firstName`, `lastName`.
Class enrollment query: `class → enrollments → student` (same shape as results page).
Attempt query: `examId` + `status: "SUBMITTED"`, selecting only minimal fields needed for `buildInsight()`: `isCorrect` and `question.topic`.

- [ ] **Step 1: Create the server page**

```tsx
// src/app/(faculty)/faculty/exams/[examId]/student-assessments/page.tsx
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { AssessmentListClient } from "./AssessmentListClient";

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
  const strengths = topicStats
    .filter((t) => t.percent >= 75)
    .sort((a, b) => b.percent - a.percent);
  const improvements = topicStats
    .filter((t) => t.percent < 75)
    .sort((a, b) => a.percent - b.percent);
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

export default async function StudentAssessmentsPage({
  params,
}: {
  params: { examId: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "FACULTY") redirect("/login");

  // Ownership check BEFORE any data query
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    select: {
      id: true,
      title: true,
      passingPercent: true,
      resultsPublished: true,
      class: {
        select: {
          id: true,
          code: true,
          facultyId: true,
          enrollments: {
            select: {
              student: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          },
        },
      },
    },
  });

  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const rawAttempts = await prisma.examAttempt.findMany({
    where: { examId: params.examId, status: "SUBMITTED" },
    select: {
      id: true,
      studentId: true,
      score: true,
      percent: true,
      passed: true,
      answers: {
        select: {
          isCorrect: true,
          question: { select: { topic: true } },
        },
      },
    },
  });

  const attempts = rawAttempts.map((a) => {
    const topicStats = buildTopicStats(a.answers);
    const insightText = buildInsight(topicStats, a.percent ?? null, a.passed ?? null);
    return {
      id: a.id,
      studentId: a.studentId,
      score: a.score,
      percent: a.percent,
      passed: a.passed,
      insightText,
    };
  });

  const students = exam.class.enrollments.map((e) => ({
    studentId: e.student.id,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  return (
    <AssessmentListClient
      students={students}
      attempts={attempts}
      exam={{
        id: exam.id,
        title: exam.title,
        classCode: exam.class.code,
        passingPercent: exam.passingPercent ?? 75,
        resultsPublished: exam.resultsPublished,
      }}
    />
  );
}
```

- [ ] **Step 2: Commit**

```
git add src/app/\(faculty\)/faculty/exams/\[examId\]/student-assessments/page.tsx
git commit -m "feat: add student-assessments server page with auth, ownership, and insightText precomputation"
```

---

## Task 3: Client Component

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/student-assessments/AssessmentListClient.tsx`

**Context:** This `"use client"` component receives the raw data from the server page and owns all display logic. It imports `buildInsightBadge` and `deriveRowState` from `@/lib/assessment-list` — do NOT reimplement them here.

Key constraints from spec:
- Grouping is computed once before filtering (not re-derived on filter change)
- Every row renders exactly 5 `<td>` cells regardless of state
- Group structure (both sections) is always rendered; only rows within each section are filtered
- Badge tooltip uses native `title` prop (the `Badge` component spreads `...rest` onto the `<span>`)
- `insightText` comes from the server — the client MUST NOT recompute it

The `Badge` component accepts these `variant` values: `"default" | "success" | "warning" | "danger" | "info" | "gold" | "draft" | "published" | "closed"`. Map insight badges as: Strong→`"success"`, Satisfactory→`"info"`, At Risk→`"warning"`, Needs Review→`"danger"`.

The `Table` component has a `density` prop — use `density="compact"` for the dense roster layout.

- [ ] **Step 1: Create the client component**

```tsx
// src/app/(faculty)/faculty/exams/[examId]/student-assessments/AssessmentListClient.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { buildInsightBadge, deriveRowState } from "@/lib/assessment-list";
import type { InsightBadge, RowState } from "@/lib/assessment-list";

type Student = {
  studentId: string;
  firstName: string;
  lastName: string;
};

type Attempt = {
  id: string;
  studentId: string;
  score: number | null;
  percent: number | null;
  passed: boolean | null;
  insightText: string;
};

type ExamMeta = {
  id: string;
  title: string;
  classCode: string;
  passingPercent: number;
  resultsPublished: boolean;
};

type DerivedRow = {
  studentId: string;
  firstName: string;
  lastName: string;
  attempt: Attempt | null;
  state: RowState;
  insightBadge: InsightBadge | null;
};

type Filter = "all" | "encoded" | "not-encoded";

const BADGE_VARIANT: Record<InsightBadge, "success" | "info" | "warning" | "danger"> = {
  Strong: "success",
  Satisfactory: "info",
  "At Risk": "warning",
  "Needs Review": "danger",
};

const FILTER_LABELS: Record<Filter, string> = {
  all: "All Students",
  encoded: "Encoded only",
  "not-encoded": "Not Encoded only",
};

function buildDerivedRows(
  students: Student[],
  attempts: Attempt[],
  resultsPublished: boolean,
  passingPercent: number
): DerivedRow[] {
  const attemptMap = new Map(attempts.map((a) => [a.studentId, a]));
  return students.map((s) => {
    const attempt = attemptMap.get(s.studentId) ?? null;
    const state = deriveRowState(attempt !== null, resultsPublished);
    const insightBadge =
      attempt !== null && attempt.percent !== null
        ? buildInsightBadge(attempt.percent, passingPercent)
        : null;
    return {
      studentId: s.studentId,
      firstName: s.firstName,
      lastName: s.lastName,
      attempt,
      state,
      insightBadge,
    };
  });
}

export function AssessmentListClient({
  students,
  attempts,
  exam,
}: {
  students: Student[];
  attempts: Attempt[];
  exam: ExamMeta;
}) {
  const [filter, setFilter] = useState<Filter>("all");

  // Derive all rows and groups ONCE — not inside a conditional or after filter state
  const allRows = buildDerivedRows(
    students,
    attempts,
    exam.resultsPublished,
    exam.passingPercent
  );

  const encodedRows: DerivedRow[] = allRows
    .filter((r) => r.state !== "NOT_ENCODED")
    .sort((a, b) => (b.attempt?.percent ?? 0) - (a.attempt?.percent ?? 0));

  const notEncodedRows: DerivedRow[] = allRows
    .filter((r) => r.state === "NOT_ENCODED")
    .sort((a, b) => a.lastName.localeCompare(b.lastName));

  const encodedCount = encodedRows.length;
  const notEncodedCount = notEncodedRows.length;
  const totalCount = allRows.length;

  // Apply filter to each group independently — never regroup
  const showEncoded = filter !== "not-encoded";
  const showNotEncoded = filter !== "encoded";
  const visibleCount =
    (showEncoded ? encodedRows.length : 0) +
    (showNotEncoded ? notEncodedRows.length : 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
          <Link
            href={`/faculty/exams/${exam.id}/results`}
            className="hover:text-slate-700 transition-colors"
          >
            ← Results
          </Link>
          <span>/</span>
          <span className="text-slate-700 font-medium">All Students</span>
        </div>
        <h1 className="page-title">{exam.title}</h1>
        <p className="body-text mt-1">
          {exam.classCode} &middot; {encodedCount} encoded &middot; {notEncodedCount} not
          encoded &middot; {totalCount} total enrolled
        </p>
      </div>

      {/* Filter toggle */}
      <div className="flex gap-2 flex-wrap">
        {(["all", "encoded", "not-encoded"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={[
              "px-3 py-1.5 text-sm rounded-lg border font-medium transition-colors",
              filter === f
                ? "bg-brand-600 text-white border-brand-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50",
            ].join(" ")}
          >
            {FILTER_LABELS[f]}
          </button>
        ))}
      </div>

      {/* Empty state — only when no rows at all */}
      {visibleCount === 0 && (
        <p className="text-sm text-slate-400 py-8 text-center">
          No students match this filter.
        </p>
      )}

      {/* Table — always rendered when there are rows to show */}
      {visibleCount > 0 && (
        <Table density="compact">
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Status</TH>
              <TH>Score</TH>
              <TH>Insight</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {/* Group 1: Encoded Students */}
            {showEncoded &&
              encodedRows.map((row) => (
                <TR key={row.studentId}>
                  {/* td 1 */}
                  <TD className="font-medium">
                    {row.lastName}, {row.firstName}
                  </TD>
                  {/* td 2 */}
                  <TD>
                    {row.state === "RELEASED" ? (
                      <Badge variant="success" dot>
                        Released
                      </Badge>
                    ) : (
                      <Badge variant="warning" dot>
                        Pending Release
                      </Badge>
                    )}
                  </TD>
                  {/* td 3 */}
                  <TD className="tabular-nums">
                    {row.attempt?.percent != null ? (
                      <span
                        className={
                          row.attempt.passed
                            ? "font-semibold text-emerald-600"
                            : "font-semibold text-red-500"
                        }
                      >
                        {row.attempt.percent.toFixed(1)}%
                      </span>
                    ) : (
                      "—"
                    )}
                  </TD>
                  {/* td 4 */}
                  <TD>
                    {row.insightBadge ? (
                      <Badge
                        variant={BADGE_VARIANT[row.insightBadge]}
                        title={row.attempt?.insightText}
                      >
                        {row.insightBadge}
                      </Badge>
                    ) : null}
                  </TD>
                  {/* td 5 */}
                  <TD>
                    {row.attempt ? (
                      <Link
                        href={`/faculty/exams/${exam.id}/preview/${row.attempt.id}`}
                        className="text-sm font-medium text-brand-600 hover:text-brand-800 transition-colors"
                      >
                        View →
                      </Link>
                    ) : null}
                  </TD>
                </TR>
              ))}

            {/* Group divider — always rendered when both groups have data and filter is "all" */}
            {filter === "all" && encodedRows.length > 0 && notEncodedRows.length > 0 && (
              <TR>
                <TD
                  colSpan={5}
                  className="!py-1 bg-slate-50 !border-t !border-b border-slate-200"
                >
                  <span className="sr-only">Not encoded students below</span>
                </TD>
              </TR>
            )}

            {/* Group 2: Not Encoded Students */}
            {showNotEncoded &&
              notEncodedRows.map((row) => (
                <TR key={row.studentId}>
                  {/* td 1 */}
                  <TD className="font-medium">
                    {row.lastName}, {row.firstName}
                  </TD>
                  {/* td 2 */}
                  <TD>
                    <Badge variant="default">Not Encoded</Badge>
                  </TD>
                  {/* td 3 — empty, preserves column alignment */}
                  <TD>—</TD>
                  {/* td 4 — empty */}
                  <TD />
                  {/* td 5 — empty */}
                  <TD />
                </TR>
              ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Run the full test suite**

```
npx vitest run
```

Expected: All tests pass. (The client component itself is not unit-tested — its pure logic is covered by the library tests in Task 1.)

- [ ] **Step 3: Commit**

```
git add src/app/\(faculty\)/faculty/exams/\[examId\]/student-assessments/AssessmentListClient.tsx
git commit -m "feat: add AssessmentListClient with filter, grouping, and insight badge table"
```

---

## Task 4: Add Entry Point Link to Results Page

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

**Context:** The results page header (lines ~192–207) has a flex row with the page title on the left and an "Export CSV" link on the right. Add a "View All Students →" link in that same flex row, to the left of the Export CSV link.

The current header block looks like this (from the existing file):

```tsx
{/* Header */}
<div className="flex items-start justify-between flex-wrap gap-3">
  <div>
    <h1 className="page-title">Results</h1>
    <p className="body-text mt-1">{exam.title} · passing at {exam.passingPercent}%</p>
  </div>
  <Link
    href={`/api/exams/${exam.id}/results/export`}
    className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-4 py-2 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
  >
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
    Export CSV
  </Link>
</div>
```

- [ ] **Step 1: Add "View All Students →" link**

Replace the header block. The two action links are wrapped in a `flex gap-2` div:

```tsx
{/* Header */}
<div className="flex items-start justify-between flex-wrap gap-3">
  <div>
    <h1 className="page-title">Results</h1>
    <p className="body-text mt-1">{exam.title} · passing at {exam.passingPercent}%</p>
  </div>
  <div className="flex items-center gap-2 flex-wrap">
    <Link
      href={`/faculty/exams/${exam.id}/student-assessments`}
      className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-4 py-2 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
    >
      View All Students →
    </Link>
    <Link
      href={`/api/exams/${exam.id}/results/export`}
      className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-4 py-2 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
      </svg>
      Export CSV
    </Link>
  </div>
</div>
```

- [ ] **Step 2: Run the full test suite**

```
npx vitest run
```

Expected: All tests still pass. No regressions.

- [ ] **Step 3: Commit**

```
git add src/app/\(faculty\)/faculty/exams/\[examId\]/results/page.tsx
git commit -m "feat: add View All Students link to faculty results page header"
```

---

## Verification Checklist

After all tasks complete, verify:

- [ ] Navigating to `/faculty/exams/[examId]/results` shows "View All Students →" button
- [ ] Clicking it loads the assessment list page with faculty auth
- [ ] Enrolled students with submitted attempts appear in Group 1 (Encoded) sorted by score desc
- [ ] Enrolled students with no attempt appear in Group 2 (Not Encoded) sorted by last name
- [ ] Each row has exactly 5 table cells
- [ ] Insight badge tooltip shows full insight sentence on hover
- [ ] "Encoded only" filter hides Group 2 rows but keeps Group 1
- [ ] "Not Encoded only" filter hides Group 1 rows but keeps Group 2
- [ ] Filter changes do not reorder the groups
- [ ] "View →" links go to `/faculty/exams/[examId]/preview/[attemptId]`
- [ ] A student with no attempt shows "—" for score and empty cells for insight and action
- [ ] Accessing the page as a non-faculty user redirects to `/login`
- [ ] Accessing an exam the faculty does not own redirects to `/faculty`
