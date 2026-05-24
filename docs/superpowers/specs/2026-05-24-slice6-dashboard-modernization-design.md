# Slice 6: Dashboard Modernization — Design Spec

**Date:** 2026-05-24
**Status:** Approved

---

## Goal

Transform the Admin and Faculty dashboards from navigation landing pages into meaningful, data-rich operational dashboards. No fake analytics, no third-party chart libraries, no AI — pure rule-based aggregation from the existing Prisma schema.

---

## Constraints

- **No new API routes** — all data fetched server-side in `page.tsx` using Prisma directly
- **No new client components** unless strictly needed (all widgets are read-only, so everything can be a server component)
- **No AI** — topic weakness is rule-based percent aggregation only
- **Do not expose `correctChoice`** — answer key must never reach the client
- **Do not refactor working faculty architecture** — existing routes, layouts, and components remain untouched
- **No third-party chart libraries** — CSS bars only (same pattern as `results/page.tsx`)
- **Preserve passing build** — `tsc` and `next build` must remain clean

---

## Admin Dashboard (`src/app/(admin)/admin/page.tsx`)

### Layout

Three rows, all server-rendered:

**Row 1 — Platform Stats (5 cards)**

| Card | Value |
|---|---|
| Faculty | `prisma.user.count({ where: { role: 'FACULTY' } })` |
| Students | `prisma.user.count({ where: { role: 'STUDENT' } })` |
| Classes | `prisma.class.count()` |
| Exams | `prisma.exam.count()` |
| Pending Scoring | `prisma.examAttempt.count({ where: { status: 'IN_PROGRESS' } })` |

Pending Scoring card uses a warning accent (yellow background) when count > 0.

**Row 2 — Two-column: Exam Status Distribution + Faculty Activity**

*Exam Status Distribution:*
- `prisma.exam.groupBy({ by: ['status'], _count: { id: true } })`
- Renders three CSS bar rows: Draft (slate), Published (indigo), Closed (green)
- Bar width = `(count / totalExams) * 100%`, capped at 100%
- Same CSS-bar pattern used in `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

*Faculty Activity:*
- Prisma `groupBy` does not support `include`, so use two steps:
  1. `prisma.class.findMany({ include: { faculty: true, _count: { select: { exams: true } } } })`
  2. Aggregate in JS: group by `faculty.id`, sum `_count.exams` per faculty member
- Rendered as a sorted list (most exams first), showing `faculty.lastName` + total exam count
- Faculty members with 0 exams across all their classes are shown with count 0 (they appear because we query all classes, not just those with exams)

**Row 3 — Two-column: Spotlight Issues + Recent Submissions**

*Spotlight Issues:*
- Exams with 0 questions: `prisma.exam.count({ where: { questions: { none: {} } } })`
- Classes with 0 exams: `prisma.class.count({ where: { exams: { none: {} } } })`
- Rendered as two rows; counts shown as colored badges (red ≥ 1, neutral = 0)
- If both counts are 0, the card shows "No issues found" in muted text

*Recent Submissions:*
- `prisma.examAttempt.findMany({ where: { status: 'SUBMITTED' }, orderBy: { enteredAt: 'desc' }, take: 5, include: { student: true, exam: true } })`
- Columns: student name, exam title, score percent, passed/failed badge
- Timestamp shown as relative time (e.g. "2h ago") — computed server-side with a simple helper

### Files Changed

- `src/app/(admin)/admin/page.tsx` — rewrite (currently: basic stat cards + quick links + recent exams)

---

## Faculty Dashboard (`src/app/(faculty)/faculty/page.tsx`)

### Layout

Three rows, all server-rendered:

**Row 1 — Personal Stats (5 cards)**

All queries scoped to the current faculty member's classes.

| Card | Value |
|---|---|
| Classes | `prisma.class.count({ where: { facultyId } })` |
| Exams | `prisma.exam.count({ where: { class: { facultyId } } })` |
| Pending Scoring | `prisma.examAttempt.count({ where: { status: 'IN_PROGRESS', exam: { class: { facultyId } } } })` |
| Avg Score | Average of `examAttempt.percent` across all `SUBMITTED` attempts on faculty's exams |
| Pass Rate | `(submittedAttempts where passed = true) / totalSubmittedAttempts * 100` |

Pending Scoring card uses warning accent when > 0. Avg Score and Pass Rate show `—` when no submitted attempts exist yet.

**Row 2 — Two-column: Needs Attention + Topic Weakness**

*Needs Attention:*
- Queries: exams with 0 questions (`_count.questions = 0`) AND exams with status `DRAFT`
- A single query: `prisma.exam.findMany({ where: { class: { facultyId }, OR: [{ status: 'DRAFT' }, { questions: { none: {} } }] }, include: { class: true, _count: { select: { questions: true } } } })`
- Rendered as a compact list: exam title + class code + badge indicating the issue ("0 questions" in red, "Draft" in slate)
- If empty: "All exams are published and have questions." in muted text

*Topic Weakness (cross-exam analysis):*

Rule-based aggregation — no AI:

```
1. Fetch all AttemptAnswers for SUBMITTED attempts on faculty's exams:
   prisma.attemptAnswer.findMany({
     where: { attempt: { status: 'SUBMITTED', exam: { class: { facultyId } } } },
     include: { question: { select: { topic: true } } }
   })

2. Aggregate per topic:
   topicMap[topic] = { correct: N, total: N }

3. Filter: only topics with a non-null, non-empty topic string

4. Compute percent = correct / total * 100

5. Sort ascending (weakest first), take top 5

6. Label thresholds:
   < 60%  → "weak"    (red badge)
   60–74% → "average" (yellow badge)
   ≥ 75%  → "strong"  (green badge)
```

`correctChoice` is never selected or returned — `isCorrect` from `AttemptAnswer` is the only field used.

If no topic data exists yet: "No topic data yet. Topics appear after students submit attempts." in muted text.

**Row 3 — Recent Submissions (full width)**

- `prisma.examAttempt.findMany({ where: { status: 'SUBMITTED', exam: { class: { facultyId } } }, orderBy: { enteredAt: 'desc' }, take: 5, include: { student: true, exam: { include: { class: true } } } })`
- Columns: student name, class code + exam title, score percent, passed/failed badge, relative time
- If empty: "No submissions yet."

### Files Changed

- `src/app/(faculty)/faculty/page.tsx` — rewrite (currently: 4 stat cards + recent exams list)

---

## Shared Utilities

### Relative Time Helper

A small pure function, co-located in the page file (not a shared utility — YAGNI):

```ts
function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
```

Defined once in each page file that needs it (admin and faculty).

### CSS Bar Pattern

Reuse the same technique from `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`:

```tsx
<div className="flex items-center gap-2">
  <span className="w-20 text-right text-xs text-slate-500">{label}</span>
  <div className="flex-1 bg-slate-100 rounded-sm h-2.5 overflow-hidden">
    <div className="h-full rounded-sm bg-indigo-500" style={{ width: `${pct}%` }} />
  </div>
  <span className="w-6 text-xs text-slate-600">{count}</span>
</div>
```

---

## What Is NOT In Scope

- GPA or letter grade systems (not in schema)
- Demographic analytics (not in schema)
- Predictive analytics or ML (explicitly deferred)
- Per-student breakdown on the dashboard (belongs on exam result pages)
- Charts beyond CSS bars (no Recharts, Chart.js, etc.)
- OCR / OMR modules (future)
- Any new navigation items or routes

---

## Success Criteria

1. `tsc --noEmit` passes with no errors
2. `next build` completes successfully
3. Admin dashboard shows all 5 stat cards, exam status bars, faculty activity list, spotlight issues, and recent submissions
4. Faculty dashboard shows all 5 stat cards, needs-attention list, topic weakness with correct color thresholds, and recent submissions
5. No `correctChoice` field is selected in any query
6. Both pages remain pure server components (no `"use client"` added)
