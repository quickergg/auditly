# Phase 3.3b — Institution Trends Design Spec

## Goal

Add a `/admin/trends` page that surfaces four institution-level temporal metrics grouped by academic year: pass rate, average score, exam volume, and results publication rate. This is a read-only, server-rendered dashboard with no schema changes and no new dependencies.

## Architecture

Three-layer separation — identical to Phase 3.3a (Student & Exam Intelligence):

```
Facade (getAnalytics.ts)       ← only place Prisma appears
  ↓ raw arrays
Builder (buildInstitutionTrends.ts)  ← pure function, no Prisma, fully unit-testable
  ↓ InstitutionTrendsResult
UI (/admin/trends/page.tsx)    ← server component, dumb rendering only
```

**Architectural contract (enforced throughout):**
> Builders output only absolute state. No temporal interpretation, no slope computation, no forecasting logic. Those belong in the UI or future predictive layers.

## Files

| File | Action | Responsibility |
|---|---|---|
| `src/lib/analytics/types.ts` | Modify | Add 5 new types |
| `src/lib/analytics/buildInstitutionTrends.ts` | Create | Pure aggregation builder |
| `src/lib/analytics/__tests__/buildInstitutionTrends.test.ts` | Create | Unit tests |
| `src/lib/analytics/getAnalytics.ts` | Modify | Add `getInstitutionTrends()` export |
| `src/app/(admin)/admin/trends/page.tsx` | Create | Server component page |
| `src/lib/nav-config.ts` | Modify | Add `"trends"` to `IconKey`, insert nav entry |
| `src/components/Sidebar.tsx` | Modify | Add `IconTrendingUp` SVG, register in `ICON_MAP` |

No schema changes. No new npm dependencies.

---

## Locked Metric Definitions

| Metric | Numerator | Denominator | Unit |
|---|---|---|---|
| Exam Volume | — | — | count of PUBLISHED + CLOSED exams |
| Pass Rate | SUBMITTED attempts where `passed === true` | all SUBMITTED attempts across active exams | % (0–100) |
| Avg Score | sum of `attempt.percent` (non-null) | count of non-null `attempt.percent` values | % (0–100) |
| Publication Rate | active exams where `resultsPublished === true` | active exams (`submittedAttempts.length > 0`) | % (0–100) |

**Active exam** = any PUBLISHED or CLOSED exam with at least one SUBMITTED attempt. This is the institution's canonical "unit of truth" for behavioral metrics.

**Null semantics (strictly enforced):**
- `null` = no denominator exists (not measurable)
- `0` = denominator exists, measured value is zero (meaningful signal)
- `examVolume` is always a count (`0` not `null`) — zero exams in a year is real information
- `passRate`, `avgScore`, `publicationRate` are `null` when `activeExamCount === 0`

---

## Data Layer

### New raw input types (added to `types.ts`)

```ts
export type TrendAttemptRaw = {
  passed:  boolean | null;
  percent: number  | null;
};

export type TrendExamRaw = {
  academicYearId:       string;
  academicYearLabel:    string;
  academicYearStartsOn: Date;
  resultsPublished:     boolean;
  submittedAttempts:    TrendAttemptRaw[];
};

export type AcademicYearRaw = {
  id:       string;
  label:    string;
  startsOn: Date;
};
```

`TrendExamRaw` carries denormalised academic year fields directly — the builder never resolves IDs to labels. `status` is not present in the raw type: the facade's `where` clause already constrains to `PUBLISHED | CLOSED`, making status a fetch constraint, not a builder input.

### New result types (added to `types.ts`)

```ts
export type TrendDataPoint = {
  yearLabel:        string;
  startsOn:         Date;
  examVolume:       number;         // PUBLISHED + CLOSED exams in this year
  activeExamCount:  number;         // exams with ≥ 1 SUBMITTED attempt
  passRate:         number | null;  // null when activeExamCount === 0
  avgScore:         number | null;  // null when activeExamCount === 0 or all percents are null
  publicationRate:  number | null;  // null when activeExamCount === 0
};

export type InstitutionTrendsResult = {
  dataPoints:    TrendDataPoint[];  // sorted by startsOn ascending
  yearsWithData: number;            // count of points where activeExamCount > 0
};
```

### Facade function (`getAnalytics.ts`)

New export `getInstitutionTrends(scope: AnalyticsScope)`. For Phase 3.3b only `{ type: "institution" }` is meaningful; the scope parameter is accepted for forward compatibility with Phase 3.4.

Two parallel Prisma queries:

```ts
const [years, exams] = await Promise.all([
  prisma.academicYear.findMany({
    orderBy: { startsOn: "asc" },
    select: { id: true, label: true, startsOn: true },
  }),
  prisma.exam.findMany({
    where: { status: { in: ["PUBLISHED", "CLOSED"] } },
    select: {
      resultsPublished: true,
      class: {
        select: {
          academicYear: {
            select: { id: true, label: true, startsOn: true },
          },
        },
      },
      attempts: {
        where: { status: "SUBMITTED" },
        select: { passed: true, percent: true },
      },
    },
  }),
]);
```

The facade then maps the Prisma result into `AcademicYearRaw[]` and `TrendExamRaw[]` and passes them to `buildInstitutionTrends`. No computation in the facade.

Fields never fetched: `correctChoice`, `passwordHash`, `studentId`, `userId`, any PII beyond what is needed for aggregation.

---

## Builder (`buildInstitutionTrends.ts`)

```ts
export function buildInstitutionTrends(
  years: AcademicYearRaw[],
  exams: TrendExamRaw[],
): InstitutionTrendsResult
```

**Algorithm:**

1. Group exams into `Map<academicYearId, TrendExamRaw[]>`. All year IDs are seeded from `years` so years with zero exams get an empty array (not a missing key).

2. Sort `years` by `startsOn` ascending (defensive sort — facade provides pre-sorted, builder enforces).

3. For each year compute one `TrendDataPoint`:

```
examVolume     = exams in this year (all, since where-clause already filtered)
activeExams    = examVolume subset where submittedAttempts.length > 0
activeExamCount = activeExams.length

if activeExamCount === 0:
  → passRate = null, avgScore = null, publicationRate = null

else:
  allAttempts = flatMap(activeExams → submittedAttempts)

  if allAttempts.length === 0:          // defensive guard; shouldn't occur
    → all three rates = null

  passRate = (count where passed === true / allAttempts.length) × 100
             → valid even when all percent values are null

  scoredAttempts = allAttempts where percent !== null
  avgScore = scoredAttempts.length > 0
    ? mean(scoredAttempts.map(a => a.percent))
    : null

  publishedActiveExams = activeExams where resultsPublished === true
  publicationRate = (publishedActiveExams.length / activeExamCount) × 100
```

4. Return `{ dataPoints, yearsWithData }`.

**What the builder does NOT do:**
- No slope or trend direction computation
- No threshold flagging
- No comparisons between years
- No forecasting or projection

---

## UI Page (`/admin/trends/page.tsx`)

Server component. No client boundary. Auth guard → fetch → render.

```ts
const user = await getCurrentUser();
if (!user || user.role !== "ADMIN") redirect("/login");

const trends = await getInstitutionTrends({ type: "institution" });
```

### Two-zone layout

**Zone 1 — Summary cards (interpretation layer)**

Four cards, rendered in a responsive grid. Each card shows the metric name, the value from the "current year", and a trend arrow.

**Current year rule:** the most recent `TrendDataPoint` where `activeExamCount > 0`. If no such point exists, the `yearsWithData === 0` empty state renders instead of cards.

**Trend arrow rule:** slope is computed via the existing `computeSlope` utility applied to the last N non-null values for that metric. Arrow renders only when ≥ 3 non-null data points exist. With 1–2 points, the card shows the value but no arrow.

| Metric | Arrow ↑ means | Arrow ↓ means |
|---|---|---|
| Pass Rate | more students passing | more students failing |
| Avg Score | higher scores over time | lower scores over time |
| Publication Rate | faster/more complete result release | delayed or incomplete release |
| Exam Volume | no arrow shown — descriptive only | (same) |

The Exam Volume card renders its value as `"N exams delivered"` with a sub-label `"(descriptive — not directional)"`. The absent arrow is intentional and the label makes that explicit to prevent users from interpreting silence as stability.

**Zone 2 — History table (truth layer)**

One row per academic year, oldest first. Columns: Year, Exams Delivered, Active Exams, Pass Rate, Avg Score, Publication Rate.

Cell rendering:
- `null` → `"—"` (no denominator — not measurable this year)
- `0` → `"0%"` or `"0"` (measured zero — strong signal, must not look like missing data)
- Numeric values → `"74.2%"`, `"24"`, etc.

`activeExamCount` appears as a sub-label within the row (e.g., `"14 active"`) to give context for the rate calculations without cluttering the metric columns.

### Empty states

| Condition | Render |
|---|---|
| `yearsWithData === 0` | Full-page `EmptyState`: "No exam activity recorded yet. Trends will appear once students complete exams." |
| `dataPoints.length > 0` but `yearsWithData === 0` | Same full-page empty state |
| `yearsWithData === 1` | Table and cards render; no trend arrows on any metric (single data point, no slope) |
| `yearsWithData >= 2` | Full render; arrows shown per metric where ≥ 3 non-null values exist |

---

## Navigation

New sidebar entry in the ANALYTICS group, placed between "Intelligence" and "Scheduled Reports":

```ts
// nav-config.ts
{ href: "/admin/trends", label: "Trends", iconKey: "trends",
  isActive: (p) => p.startsWith("/admin/trends") }
```

```ts
// Sidebar.tsx — new SVG function
function IconTrendingUp() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"
        strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="17 6 23 6 23 12"
        strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ICON_MAP addition
trends: <IconTrendingUp />
```

`"trends"` is added to the `IconKey` union in `nav-config.ts`.

---

## Testing

Builder is a pure function — all meaningful logic is unit-testable without Prisma.

Key test cases for `buildInstitutionTrends`:

- Empty years array → `{ dataPoints: [], yearsWithData: 0 }`
- Years with no exams → all metrics null, examVolume 0
- Year with exams but no submitted attempts → rates null, examVolume > 0
- Pass rate computed correctly across multiple active exams
- Avg score null when all `percent` values are null (passRate still valid)
- Publication rate: only counts active exams in denominator
- Sort order: output is always startsOn ascending regardless of input order
- `yearsWithData` count matches actual non-zero activeExamCount points

---

## Phase 3.4 Integration Notes

This design is forward-compatible with predictive analytics:

- `getInstitutionTrends` accepts `AnalyticsScope` already — extending to faculty or class scope requires only a new where-clause branch in the facade
- `TrendDataPoint` is additive — new fields (e.g., `forecastedPassRate`) can be appended without breaking consumers
- Builder separation means Phase 3.4 can wrap `buildInstitutionTrends` output with a forecasting layer rather than modifying the builder itself
- The "current year = latest with activeExamCount > 0" rule is the same anchor point predictive models will use for their baseline
