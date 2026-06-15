# Class Assessment List View — Design Spec

**Date:** 2026-06-15
**Feature:** Faculty roster view for a single exam, showing encoding + publication state per student

---

## Overview

The existing faculty results page (`/faculty/exams/[examId]/results`) provides aggregate analytics but no per-student roster. This feature adds a new page — the Class Assessment List — that shows all enrolled students with their encoding state, score, insight badge, and a link to the single-student preview.

This is the "analytics browser" layer that complements the existing "inspection tool" (single-student preview). It is a faculty-only, dense, scannable view. It does NOT reuse any student-facing UI.

---

## Domain Model

### Core Rule: Attempt Existence = Encoding Completion

This is a paper-based OMR encoding workflow — not a live online exam tracker. There is no "in progress" state.

```
ExamAttempt exists   → student has been encoded
No ExamAttempt       → student has not been encoded yet
```

There is no intermediate entity. "In Progress" is not a valid domain concept and must not appear in the implementation.

### Three-State Row Model

Each enrolled student is classified into exactly one of these states:

| Condition | State |
|---|---|
| No `ExamAttempt` record | `NOT_ENCODED` |
| Attempt exists + `!exam.resultsPublished` | `ENCODED_PENDING_RELEASE` |
| Attempt exists + `exam.resultsPublished` | `RELEASED` |

This state derivation happens entirely on the client using raw data provided by the server. The server does NOT create derived status enums or classify rows.

### Publication Flag

`resultsPublished` is a single field on the `Exam` model. It is the global switch for all attempt rows. It is applied uniformly to every row — the client must NOT infer publication state per-attempt. There is no per-attempt publish flag.

---

## Architecture

**Approach:** Server Component page + Client filter island

The server page runs two database queries (enrolled students + exam attempts), builds a raw data payload, and passes it to a client component. All display logic — state derivation, insight badge computation, grouping, sorting, filtering — lives in the client component.

**Why:** The filter toggle must feel instant. Roster size is bounded by class enrollment (never thousands of rows), so loading all data upfront and filtering in-memory is correct. URL-param-based navigation would be slower for no benefit at this scale.

---

## Section 1: Data Layer

**Page:** `src/app/(faculty)/faculty/exams/[examId]/student-assessments/page.tsx`

The server page performs two queries:

1. **All enrolled students** for this exam's class → `[{ studentId, firstName, lastName }]`
2. **All `ExamAttempt` records** for this `examId` → `[{ id, studentId, score, percent, passed, insightText }]`

Plus exam metadata: `{ examId, examTitle, passingPercent, resultsPublished }`

### `insightText` is server-precomputed — minimal data only

For each attempt, the server computes `insightText` using the existing `buildInsight()` function and includes the resulting string in the attempt DTO. The client receives `insightText` as a plain string field — it MUST NOT recompute it.

**Critical constraint:** The server MUST fetch only the minimal fields required for `buildInsight()` — specifically `percent`, `passed`, and pre-aggregated topic performance data. It MUST NOT fetch the full `answers → question → choices` chain. Fetching raw answer arrays for a roster query is a payload leak and couples this view to answer-level data it does not need. If `buildInsight()` currently requires raw answers, the correct fix is to pass it a pre-aggregated topic summary, not to pull full answers into the roster query.

The client receives `insightText` as a field — it MUST NOT recompute it. This keeps insight wording consistent across the preview page and the table tooltip.

### What the server does NOT do

- Does not compute row state (`NOT_ENCODED` / `ENCODED_PENDING_RELEASE` / `RELEASED`)
- Does not compute insight badge labels
- Does not group or sort rows
- Does not create derived status enums

---

## Section 2: Client Component

**Component:** `<AssessmentListClient>` (`src/app/(faculty)/faculty/exams/[examId]/student-assessments/AssessmentListClient.tsx`)

Receives: `students[]`, `attempts[]`, `exam` metadata (including `resultsPublished` and `passingPercent`), and `insightText` embedded in each attempt.

### State Derivation

Performed once per render by joining `students` with `attempts` by `studentId`:

```
No attempt found          → NOT_ENCODED
Attempt + !resultsPublished → ENCODED_PENDING_RELEASE
Attempt + resultsPublished  → RELEASED
```

### Insight Badge

Shown only for rows with an attempt (both `ENCODED_PENDING_RELEASE` and `RELEASED`). Faculty always sees the badge regardless of publication state.

Bands are mutually exclusive and evaluated top-down (first match wins):

```
percent >= 85                    → "Strong"       (green)
percent >= passingPercent        → "Satisfactory"  (blue/neutral)
percent >= (passingPercent - 15) → "At Risk"       (amber)
else                             → "Needs Review"  (red)
```

Tooltip displays `insightText` from the server-provided attempt DTO. The client MUST NOT recompute `insightText` under any condition.

### Grouping (computed once per render cycle, before filtering)

```
Group 1: Encoded Students (attempt exists)
  → includes RELEASED + ENCODED_PENDING_RELEASE
  → sorted by percent desc

Group 2: Not Encoded Students (no attempt)
  → sorted by last name asc
```

Grouping is computed from the full dataset before filtering is applied. Filtering does NOT trigger re-grouping or re-sorting.

### Filtering (client `useState`, no re-fetch)

Three options:
- All Students (default)
- Encoded only
- Not Encoded only

Filtering affects row visibility only within each group. It does NOT alter grouping structure or sort order. Group dividers MUST remain rendered even when the filtered result leaves one group empty — the structure is preserved so the table does not jitter or collapse. The only exception is when the filter produces zero rows total (both groups empty), in which case a single "No students match this filter" message is shown.

---

## Section 3: UI Structure

**Route:** `src/app/(faculty)/faculty/exams/[examId]/student-assessments/page.tsx`

**Entry point:** A "View All Students →" link added to the faculty results page.

### Page Header

- Exam title + class code
- Breadcrumb: `← Results` → `/faculty/exams/[examId]/results`
- Summary counts: `X encoded · Y not encoded · Z total enrolled`

### Filter Row

Three toggle buttons above the table:
- All Students (default, active state)
- Encoded only
- Not Encoded only

### Table Columns

```
Name | Status | Score | Insight | Action
```

**Column order rationale:** Status is the primary state indicator. Score is secondary and only meaningful when encoded. Placing Status before Score prevents layout confusion on NOT_ENCODED rows.

### Row Variants

| State | Status | Score | Insight | Action |
|---|---|---|---|---|
| `RELEASED` | Released | 94.7% | Badge + tooltip | View → |
| `ENCODED_PENDING_RELEASE` | Pending Release | 81.0% | Badge + tooltip | View → |
| `NOT_ENCODED` | Not Encoded | — | — | empty `<td>` |

- "View →" links to `/faculty/exams/[examId]/preview/[attemptId]`
- Every row MUST render exactly 5 `<td>` elements regardless of state — NOT_ENCODED rows use empty `<td />` cells for Score, Insight, and Action. Omitting cells breaks column alignment and causes React hydration mismatches.
- The Status column is display-only. It is NOT a database field, MUST NOT be re-normalized into a backend enum, MUST NOT be persisted, MUST NOT be logged as canonical state, and MUST NOT appear in any API response. Status values are derived constants only.

### Group Divider

A subtle visual divider (spacing only, no section heading) separates Encoded Students from Not Encoded Students. Filtering does NOT collapse this structure.

### What is NOT in V1

- No "Send Reminder" action for NOT_ENCODED rows
- No per-student notification from this page
- No export from this page (export already exists on the results page)

---

## Security

- Faculty auth check required (same pattern as existing faculty pages)
- Ownership check: faculty must own the exam's class before any database query
- **Ordering invariant:** The ownership check MUST execute in the server component BEFORE any query for students or attempts. No data — not even enrollment counts — may be fetched before ownership is confirmed. This prevents data prefetch leaks in edge caching scenarios and eliminates unnecessary DB load on unauthorized requests.
- No student-visible data is exposed — this page is faculty-only

---

## Constraints Inherited from Prior Work

- `buildInsight()` logic must not be duplicated — call the existing function, include output in attempt DTO
- `correctChoice` and answer keys must never be exposed to students (not applicable here — page is faculty-only, but the preview link must use the existing faculty preview route, not the student route)
- `GEMINI_API_KEY` must never reach the client bundle — `insightText` is precomputed server-side and passed as a plain string

---

## File Summary

| File | Action |
|---|---|
| `src/app/(faculty)/faculty/exams/[examId]/student-assessments/page.tsx` | Create — server component, auth + query |
| `src/app/(faculty)/faculty/exams/[examId]/student-assessments/AssessmentListClient.tsx` | Create — client component, all display logic |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify — add "View All Students" link |
