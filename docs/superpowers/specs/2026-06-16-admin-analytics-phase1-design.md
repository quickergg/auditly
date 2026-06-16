# Admin Analytics & Reporting — Phase 1 Design

## Goal

Upgrade the Admin module with two focused capabilities:

1. **CSV Data Exports** — a dedicated `/admin/reports` page that lets the admin download full-dataset CSVs for students, faculty, exams, and attempts
2. **Dashboard Analytics Upgrades** — two new KPI cards and two server-rendered histograms added to the existing `/admin` dashboard

Phase 2 (audit logs, advanced filters) and Phase 3 (PDF/Excel, scheduled reports) are explicitly out of scope.

---

## Architecture

### New files

```
src/lib/admin/exports/
  toCsv.ts              — shared CSV serialization utility
  exportStudents.ts     — students exporter
  exportFaculty.ts      — faculty exporter
  exportExams.ts        — exams exporter
  exportAttempts.ts     — attempts exporter

src/app/api/admin/exports/[type]/
  route.ts              — thin router; auth guard + switch → exporter

src/app/(admin)/admin/reports/
  page.tsx              — static server component; 4 download cards
```

### Modified files

```
src/app/(admin)/admin/page.tsx        — add 2 KPI cards + 2 histograms
src/app/(admin)/admin/AdminNav.tsx    — add "Reports" nav link
```

### Untouched

Existing admin layout, AppShell, Users page, Academic Years page, and all non-admin routes are unchanged.

---

## Part 1: Dashboard Additions

### New KPI Cards

Two cards are appended to the existing row of five:

**Published Attempts Count** (internal: `publishedAttemptsCount`)

UI label: "Published Results"

```ts
count = ExamAttempt WHERE status = "SUBMITTED" AND exam.resultsPublished = true
```

Counts attempt records whose results are currently visible to students. The naming separates the encoding lifecycle (`status = SUBMITTED` = final) from the visibility gate (`resultsPublished` = student-facing).

**Average Passing Rate** (internal: `publishedPassingRate`)

```ts
const passingRate =
  totalSubmitted === 0 ? null : (totalPassed / totalSubmitted) * 100;
```

Where:
- `totalSubmitted` = count of `ExamAttempt` with `status = "SUBMITTED"` and `percent != null`
- `totalPassed` = count within that set where `passed = true`
- Returns `null` (not `NaN`) when no attempts exist; UI renders "—" instead of "0%"

Each student attempt has equal weight (no per-exam averaging that would bias small exams).

### Histograms

Both histograms share a single base query — computed once, derived twice:

```ts
const submittedAttempts = await prisma.examAttempt.findMany({
  where: { status: "SUBMITTED", percent: { not: null } },
  select: { percent: true, passed: true },
});
```

**Pass / Fail Histogram**

Two rows, institution-wide:
```
Pass  ████████████████  82%  (n = 410)
Fail  ████              18%  (n =  90)
```

Rendered using the existing `AnimatedBar` component. Counts derived from `submittedAttempts` — no second query.

**Score Distribution Histogram**

Five bands:
```
0–20%    █               4%
21–40%   ███             9%
41–60%   ████████       23%
61–80%   ████████████   38%
81–100%  ███████        26%
```

Bands computed server-side by bucketing `percent` values from `submittedAttempts`. Rendered as a vertical list of labelled `AnimatedBar` rows.

Empty state: if `submittedAttempts.length === 0`, both histogram sections render "No results recorded yet." instead of bars.

**Phase 1 scaling note:** Loading all submitted attempts into memory is acceptable for Phase 1 class sizes. At 10k–100k+ attempts, this becomes a memory bottleneck; the Phase 2 migration path is Prisma `groupBy` or SQL aggregation views. No action needed now.

### Data Fetching

All six KPI values (existing five + two new) are fetched in parallel:

```ts
const [kpi1, kpi2, kpi3, kpi4, kpi5, kpi6, submittedAttempts] =
  await Promise.all([...]);
```

Zero N+1 queries. All KPIs use Prisma `_count` aggregations except Average Passing Rate (derived in JS from two counts) and the histograms (derived in JS from `submittedAttempts`).

---

## Part 2: Reports Page

### Route

`/admin/reports` — server component, no client JS, no state.

### Layout

Page header: "Admin Reports" with a subtitle explaining this is a data extraction surface.

Four export cards in a vertical list, one per dataset:

```
┌──────────────────────────────────────────────┐
│ Students                                     │
│ All student accounts with exam statistics    │
│                          [Download CSV ↓]   │
└──────────────────────────────────────────────┘
```

Each card contains:
- Dataset name (bold)
- One-line description of what is included
- Anchor tag linking to the export endpoint

### Download Links

```html
<a href="/api/admin/exports/students">Download CSV ↓</a>
<a href="/api/admin/exports/faculty">Download CSV ↓</a>
<a href="/api/admin/exports/exams">Download CSV ↓</a>
<a href="/api/admin/exports/attempts">Download CSV ↓</a>
```

No `download` attribute. The server controls the filename via `Content-Disposition`. The browser follows the link and saves the file.

### Auth

The `reports/page.tsx` server component checks `getCurrentUser()` and redirects to `/login` if the user is not an admin — identical pattern to other admin pages.

### Phase 1 Constraints

No filters, no date ranges, no search, no selection. Full-dataset exports only. These belong in Phase 2.

---

## Part 3: Export API

### Route

`GET /api/admin/exports/[type]`

Valid values for `[type]`: `students`, `faculty`, `exams`, `attempts`

### Route Handler (`route.ts`)

Thin — approximately 35 lines:

```ts
export const dynamic = "force-dynamic";
```

This directive is required. Without it, Next.js edge/runtime optimizations may cache the response, leaking stale or another user's CSV data. Since every export is a fresh database read, caching must be disabled at the route level.

Handler steps:

1. `getCurrentUser()` — return `401` if not authenticated or not `ADMIN`
2. Validate `type` against strict allowlist — return `400` for unknown values
3. Call the appropriate exporter function → `{ csv: string; filename: string }`
4. Return:
   ```ts
   new Response(csv, {
     headers: {
       "Content-Type": "text/csv; charset=utf-8",
       "Content-Disposition": `attachment; filename="${filename}"`,
     },
   });
   ```

### Exporter Contract

Each exporter is a pure async function:

```ts
async function exportStudents(prisma: PrismaClient): Promise<{ csv: string; filename: string }>
```

Returns a complete CSV string and a dated filename. No side effects. No awareness of HTTP.

### CSV Serialization Utility (`toCsv.ts`)

```ts
function toCsv(headers: string[], rows: string[][]): string
```

- First row is the header
- Values containing commas, double-quotes, or newlines are wrapped in double-quotes
- Internal double-quotes are escaped as `""`
- No external dependency

Shared across all four exporters.

---

## Part 4: Export Field Definitions

All fields are constrained to data that already exists in the current schema. No schema modifications are required for Phase 1.

Fields never exported (any dataset): `passwordHash`, `User.id`, authentication tokens, session data.

### Students CSV

Filename: `students_YYYY-MM-DD.csv`

| Column | Source |
|---|---|
| Student Number | `StudentProfile.studentNumber` |
| First Name | `StudentProfile.firstName` |
| Last Name | `StudentProfile.lastName` |
| Email | `User.email` |
| Year Level | `StudentProfile.yearLevel` |
| Exams Taken | count of `ExamAttempt` where `status = "SUBMITTED"` |
| Average Score (%) | avg of `ExamAttempt.percent` where `status = "SUBMITTED"` |
| Pass Count | count of `ExamAttempt` where `passed = true` |
| Fail Count | count of `ExamAttempt` where `passed = false` |
| Account Created | `User.createdAt` |

One row per `StudentProfile`. Students with zero attempts are included (counts = 0, avg = blank).

**N+1 guard:** Student-level stats must NOT use per-student `prisma.examAttempt.findMany()` calls in a loop. Implementation must use one of:
- A single `prisma.studentProfile.findMany({ include: { user: { include: { attempts: ... } } } })` with JS aggregation per student, or
- `prisma.examAttempt.groupBy({ by: ["studentId"], ... })` with a map join

### Faculty CSV

Filename: `faculty_YYYY-MM-DD.csv`

| Column | Source |
|---|---|
| Employee ID | `FacultyProfile.employeeId` |
| First Name | `FacultyProfile.firstName` |
| Last Name | `FacultyProfile.lastName` |
| Email | `User.email` |
| Classes Count | count of `Class` via `FacultyProfile.classes` |
| Exams Created | count of `Exam` via classes |
| Students Handled | count of distinct `StudentProfile` enrolled across all their classes |
| Account Created | `User.createdAt` |

One row per `FacultyProfile`.

### Exams CSV

Filename: `exams_YYYY-MM-DD.csv`

| Column | Source |
|---|---|
| Title | `Exam.title` |
| Class Code | `Class.code` |
| Faculty Name | `FacultyProfile.firstName + lastName` |
| Total Items | `Exam.totalItems` |
| Passing % | `Exam.passingPercent` |
| Attempt Count | count of `ExamAttempt` where `status = "SUBMITTED"` |
| Results Published | `Exam.resultsPublished` (Yes / No) |
| Average Score (%) | avg of `ExamAttempt.percent` where `status = "SUBMITTED"` |
| Created Date | `Exam.createdAt` |

One row per `Exam`. All exams regardless of status (DRAFT, PUBLISHED, CLOSED).

### Attempts CSV

Filename: `attempts_YYYY-MM-DD.csv`

| Column | Source |
|---|---|
| Student Number | `StudentProfile.studentNumber` |
| Student Name | `firstName + lastName` |
| Exam Title | `Exam.title` |
| Class Code | `Class.code` |
| Score | `ExamAttempt.score` |
| Percentage | `ExamAttempt.percent` |
| Pass / Fail | `ExamAttempt.passed` (Pass / Fail / —) |
| Results Published | `Exam.resultsPublished` (Yes / No) |
| Encoded Date | `ExamAttempt.enteredAt` |
| Encoded By | `FacultyProfile.firstName + lastName` (enteredBy) |

All attempts considered final — currently defined as `status = "SUBMITTED"`. In-progress encoding rows are excluded. This phrasing is intentional: if Phase 2 introduces `GRADED`, `REVISED`, or `RE_ENCODED` states, the exporter contract should export all final states, not hard-code `SUBMITTED` as the only filter.

---

## Part 5: Security

- All export API routes: `getCurrentUser()` + `role === "ADMIN"` at top of handler, before any Prisma query
- Reports page: server-side role check + redirect
- `[type]` param validated against explicit allowlist; no dynamic query construction from user input
- Password hashes, tokens, and session data are never selected in any query
- No shared DTO between dashboard and reports — they have different concerns and different data shapes

---

## Part 6: Testing

### `toCsv.ts` — unit tests

- Basic header + row output
- Field with comma → wrapped in quotes
- Field with double-quote → escaped as `""`
- Field with newline → wrapped in quotes
- Empty rows array → header only
- Empty string field → preserved

### Exporter functions — unit tests

Each exporter is tested with mocked Prisma data:

- Returns correct headers
- Returns correct number of rows
- Maps fields correctly (spot-check 2–3 columns per exporter)
- Handles zero-record case (header row only, no data rows)
- Students with zero attempts: counts = 0, average score = blank cell

### Route handler — not unit-tested

The route is a thin switch with no logic. Auth and type validation are integration concerns covered by manual testing or future E2E tests.

### Dashboard KPIs — not unit-tested

Computed inline in a server component from Prisma results. Correctness verified by inspection and manual review against known data.

---

## Out of Scope (Phase 1)

- Filters (date range, faculty, class, status) → Phase 2
- Audit logs → Phase 2
- Trend analytics (time-series charts) → Phase 2
- Excel / PDF export → Phase 3
- Scheduled / emailed reports → Phase 3
- `lastLoginAt` tracking → requires schema change, Phase 2
- `course` / `program` on StudentProfile → requires schema change, Phase 2
