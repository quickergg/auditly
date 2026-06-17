# Phase 3.3b — Institution Trends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/admin/trends` page that aggregates institution-level exam metrics (pass rate, average score, exam volume, publication rate) by academic year and renders them as a two-zone dashboard with summary cards and a history table.

**Architecture:** Pure-builder pattern identical to Phase 3.3a — a facade function (`getInstitutionTrends`) in `src/lib/analytics/getAnalytics.ts` fetches two Prisma queries and passes flat raw arrays to a pure builder (`buildInstitutionTrends.ts`) that does all computation. The Next.js server component at `/admin/trends/page.tsx` calls only the facade and renders the result.

**Tech Stack:** Next.js 14 App Router, TypeScript, Tailwind CSS, Prisma 5.18/SQLite, Vitest 1.6.0 (`npm test` = `vitest run`). No new dependencies.

---

### Task 1: New analytics types

**Files:**
- Modify: `src/lib/analytics/types.ts`

Add five new types to the bottom of `src/lib/analytics/types.ts`. These are the raw input types consumed by the builder and the result types returned by the facade.

- [ ] **Step 1: Open the file and append the five new types**

The file currently ends after `ExamQualityResult`. Append the following block after the last type:

```ts
// ── Institution Trends raw input types ───────────────────────────────────────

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

// ── Institution Trends result types ──────────────────────────────────────────

export type TrendDataPoint = {
  yearLabel:       string;
  startsOn:        Date;
  examVolume:      number;         // count of PUBLISHED + CLOSED exams in this year
  activeExamCount: number;         // exams with ≥ 1 SUBMITTED attempt
  passRate:        number | null;  // null when activeExamCount === 0; 0–100
  avgScore:        number | null;  // null when activeExamCount === 0 or all percents null; 0–100
  publicationRate: number | null;  // null when activeExamCount === 0; 0–100
};

export type InstitutionTrendsResult = {
  dataPoints:    TrendDataPoint[];  // sorted by startsOn ascending
  yearsWithData: number;            // count of points where activeExamCount > 0
};
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors (there is one pre-existing error in `OmrUploadModal.tsx:471` — that is expected and not introduced by this task).

- [ ] **Step 3: Commit**

```bash
git add src/lib/analytics/types.ts
git commit -m "feat(analytics): add institution trends types to analytics namespace"
```

---

### Task 2: `buildInstitutionTrends` (TDD)

**Files:**
- Create: `src/lib/analytics/__tests__/buildInstitutionTrends.test.ts`
- Create: `src/lib/analytics/buildInstitutionTrends.ts`

This is the pure aggregation builder. It takes raw arrays (no Prisma) and returns `InstitutionTrendsResult`. All metric logic lives here.

**Key rules:**
- `null` = no denominator (not measurable); `0` = measured zero (strong signal — different meaning)
- `passRate` and `avgScore` denominator: all submitted attempts across active exams (per-attempt, not per-exam)
- `publicationRate` denominator: active exams only (not all PUBLISHED/CLOSED exams)
- `avgScore` excludes attempts where `percent === null`; `passRate` does not require non-null `percent`
- Sort is by `startsOn` ascending regardless of input order

- [ ] **Step 1: Write the test file**

Create `src/lib/analytics/__tests__/buildInstitutionTrends.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { buildInstitutionTrends } from "../buildInstitutionTrends";
import type { AcademicYearRaw, TrendExamRaw } from "../types";

function makeYear(id: string, label: string, year: number): AcademicYearRaw {
  return { id, label, startsOn: new Date(`${year}-06-01`) };
}

function makeExam(
  academicYearId: string,
  resultsPublished: boolean,
  attempts: Array<{ passed: boolean | null; percent: number | null }>,
): TrendExamRaw {
  return {
    academicYearId,
    academicYearLabel:    `AY ${academicYearId}`,
    academicYearStartsOn: new Date("2024-06-01"),
    resultsPublished,
    submittedAttempts: attempts,
  };
}

describe("buildInstitutionTrends", () => {
  it("returns empty dataPoints when years array is empty", () => {
    const result = buildInstitutionTrends([], []);
    expect(result.dataPoints).toEqual([]);
    expect(result.yearsWithData).toBe(0);
  });

  it("returns null metrics when year has no exams", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const result = buildInstitutionTrends(years, []);
    expect(result.dataPoints).toHaveLength(1);
    expect(result.dataPoints[0].examVolume).toBe(0);
    expect(result.dataPoints[0].activeExamCount).toBe(0);
    expect(result.dataPoints[0].passRate).toBeNull();
    expect(result.dataPoints[0].avgScore).toBeNull();
    expect(result.dataPoints[0].publicationRate).toBeNull();
    expect(result.yearsWithData).toBe(0);
  });

  it("examVolume counts exams regardless of submitted attempts", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, []),  // no attempts — still counts toward volume
      makeExam("y1", false, []),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].examVolume).toBe(2);
    expect(result.dataPoints[0].activeExamCount).toBe(0);
    expect(result.dataPoints[0].passRate).toBeNull();
  });

  it("computes pass rate as per-attempt ratio", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: 80 },
        { passed: false, percent: 60 },
        { passed: true,  percent: 90 },
        { passed: false, percent: 50 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    // 2 passed out of 4 attempts = 50%
    expect(result.dataPoints[0].passRate).toBeCloseTo(50);
  });

  it("computes pass rate across multiple active exams (not per-exam average)", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true, percent: 80 },
        { passed: true, percent: 90 },
      ]),
      makeExam("y1", false, [
        { passed: false, percent: 30 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    // 2 passed out of 3 total attempts ≈ 66.67% (not avg of 100% and 0%)
    expect(result.dataPoints[0].passRate).toBeCloseTo(66.67, 1);
  });

  it("computes avgScore excluding null percents, passRate includes all attempts", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: 80 },
        { passed: true,  percent: null },  // null percent — excluded from avgScore only
        { passed: false, percent: 60 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    // passRate: 2 passed / 3 total ≈ 66.67%
    expect(result.dataPoints[0].passRate).toBeCloseTo(66.67, 1);
    // avgScore: (80 + 60) / 2 = 70 (null excluded)
    expect(result.dataPoints[0].avgScore).toBeCloseTo(70);
  });

  it("returns null avgScore when all percents are null, passRate still valid", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: null },
        { passed: false, percent: null },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].passRate).toBeCloseTo(50);
    expect(result.dataPoints[0].avgScore).toBeNull();
  });

  it("publicationRate denominator is active exams only, not all exams", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", true,  [{ passed: true, percent: 80 }]),  // published, active
      makeExam("y1", false, [{ passed: false, percent: 40 }]), // not published, active
      makeExam("y1", true,  []),                               // published but NOT active
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].examVolume).toBe(3);
    expect(result.dataPoints[0].activeExamCount).toBe(2);
    // 1 published / 2 active = 50%
    expect(result.dataPoints[0].publicationRate).toBeCloseTo(50);
  });

  it("publicationRate is 100 when all active exams have resultsPublished", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", true, [{ passed: true, percent: 80 }]),
      makeExam("y1", true, [{ passed: true, percent: 90 }]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].publicationRate).toBeCloseTo(100);
  });

  it("publicationRate is 0 (not null) when no active exams published", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [{ passed: true, percent: 80 }]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].publicationRate).toBe(0);
  });

  it("sorts dataPoints by startsOn ascending regardless of input order", () => {
    const years = [
      makeYear("y2", "2025-2026", 2025),
      makeYear("y1", "2024-2025", 2024),
    ];
    const result = buildInstitutionTrends(years, []);
    expect(result.dataPoints[0].yearLabel).toBe("2024-2025");
    expect(result.dataPoints[1].yearLabel).toBe("2025-2026");
  });

  it("counts yearsWithData correctly across mixed years", () => {
    const years = [
      makeYear("y1", "2023-2024", 2023),
      makeYear("y2", "2024-2025", 2024),
      makeYear("y3", "2025-2026", 2025),
    ];
    const exams = [
      makeExam("y1", false, [{ passed: true, percent: 80 }]),
      // y2: no exams
      makeExam("y3", true,  [{ passed: false, percent: 45 }]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.yearsWithData).toBe(2);
    expect(result.dataPoints[1].activeExamCount).toBe(0); // y2
  });

  it("ignores exams whose academicYearId is not in the years array", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [makeExam("y_unknown", false, [{ passed: true, percent: 80 }])];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].examVolume).toBe(0);
    expect(result.dataPoints[0].activeExamCount).toBe(0);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npm test src/lib/analytics/__tests__/buildInstitutionTrends.test.ts
```

Expected: FAIL — "Cannot find module '../buildInstitutionTrends'"

- [ ] **Step 3: Implement `buildInstitutionTrends.ts`**

Create `src/lib/analytics/buildInstitutionTrends.ts`:

```ts
import type {
  AcademicYearRaw,
  TrendExamRaw,
  TrendDataPoint,
  InstitutionTrendsResult,
} from "./types";

export function buildInstitutionTrends(
  years: AcademicYearRaw[],
  exams: TrendExamRaw[],
): InstitutionTrendsResult {
  // Group exams by academicYearId; seed all years so missing entries get []
  const byYear = new Map<string, TrendExamRaw[]>();
  for (const y of years) byYear.set(y.id, []);
  for (const e of exams) {
    const arr = byYear.get(e.academicYearId);
    if (arr) arr.push(e);
  }

  // Defensive sort (facade provides pre-sorted; builder enforces)
  const sorted = [...years].sort(
    (a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime(),
  );

  const dataPoints: TrendDataPoint[] = sorted.map((year) => {
    const yearExams     = byYear.get(year.id) ?? [];
    const examVolume    = yearExams.length;
    const activeExams   = yearExams.filter((e) => e.submittedAttempts.length > 0);
    const activeExamCount = activeExams.length;

    if (activeExamCount === 0) {
      return {
        yearLabel: year.label,
        startsOn:  year.startsOn,
        examVolume,
        activeExamCount: 0,
        passRate:        null,
        avgScore:        null,
        publicationRate: null,
      };
    }

    const allAttempts = activeExams.flatMap((e) => e.submittedAttempts);

    // Defensive guard: active exam must have attempts; shouldn't be reachable
    if (allAttempts.length === 0) {
      return {
        yearLabel: year.label,
        startsOn:  year.startsOn,
        examVolume,
        activeExamCount,
        passRate:        null,
        avgScore:        null,
        publicationRate: null,
      };
    }

    const passRate =
      (allAttempts.filter((a) => a.passed === true).length / allAttempts.length) * 100;

    const scoredAttempts = allAttempts.filter(
      (a): a is { passed: boolean | null; percent: number } => a.percent !== null,
    );
    const avgScore =
      scoredAttempts.length > 0
        ? scoredAttempts.reduce((sum, a) => sum + a.percent, 0) / scoredAttempts.length
        : null;

    const publicationRate =
      (activeExams.filter((e) => e.resultsPublished).length / activeExamCount) * 100;

    return {
      yearLabel: year.label,
      startsOn:  year.startsOn,
      examVolume,
      activeExamCount,
      passRate,
      avgScore,
      publicationRate,
    };
  });

  const yearsWithData = dataPoints.filter((d) => d.activeExamCount > 0).length;

  return { dataPoints, yearsWithData };
}
```

- [ ] **Step 4: Run the tests to verify they all pass**

```bash
npm test src/lib/analytics/__tests__/buildInstitutionTrends.test.ts
```

Expected: 12 tests pass, 0 failures.

- [ ] **Step 5: Run the full test suite to check for regressions**

```bash
npm test
```

Expected: all previous tests still pass (226+ total).

- [ ] **Step 6: Commit**

```bash
git add src/lib/analytics/buildInstitutionTrends.ts src/lib/analytics/__tests__/buildInstitutionTrends.test.ts
git commit -m "feat(analytics): add buildInstitutionTrends pure builder with tests"
```

---

### Task 3: Facade — `getInstitutionTrends`

**Files:**
- Modify: `src/lib/analytics/getAnalytics.ts`

Add a new export `getInstitutionTrends` to the existing facade. This is the only place Prisma appears in the trends system.

- [ ] **Step 1: Add the import for the new builder and types at the top of the file**

The current imports block in `getAnalytics.ts` ends around line 11. Add the new builder import after the existing builder imports, and extend the type import:

```ts
// Add after line 5 (after `import { buildExamQuality }...`):
import { buildInstitutionTrends } from "./buildInstitutionTrends";

// Extend the existing type import (lines 7-11) to include the new types:
import type {
  AnalyticsScope,
  DifficultyLevel, CognitiveLevel,
  AnswerRaw, ExamRaw, StudentRaw,
  StudentRiskReport, TopicMasteryResult, ExamQualityResult,
  AcademicYearRaw, TrendExamRaw, InstitutionTrendsResult,
} from "./types";
```

- [ ] **Step 2: Add `getInstitutionTrends` at the bottom of the file, after `getExamQuality`**

```ts
export async function getInstitutionTrends(
  _scope: AnalyticsScope,
): Promise<InstitutionTrendsResult> {
  const [years, exams] = await Promise.all([
    prisma.academicYear.findMany({
      orderBy: { startsOn: "asc" },
      select:  { id: true, label: true, startsOn: true },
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
          where:  { status: "SUBMITTED" },
          select: { passed: true, percent: true },
        },
      },
    }),
  ]);

  const yearRaws: AcademicYearRaw[] = years.map((y) => ({
    id:       y.id,
    label:    y.label,
    startsOn: y.startsOn,
  }));

  const examRaws: TrendExamRaw[] = exams.map((e) => ({
    academicYearId:       e.class.academicYear.id,
    academicYearLabel:    e.class.academicYear.label,
    academicYearStartsOn: e.class.academicYear.startsOn,
    resultsPublished:     e.resultsPublished,
    submittedAttempts:    e.attempts.map((a) => ({
      passed:  a.passed,
      percent: a.percent,
    })),
  }));

  return buildInstitutionTrends(yearRaws, examRaws);
}
```

Note: `_scope` is accepted for forward compatibility with Phase 3.4 (class-level or faculty-level trend queries). In Phase 3.3b the institution scope is the only supported value; the WHERE clause fetches all exams globally.

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/analytics/getAnalytics.ts
git commit -m "feat(analytics): add getInstitutionTrends facade export"
```

---

### Task 4: Navigation and sidebar icon

**Files:**
- Modify: `src/lib/nav-config.ts`
- Modify: `src/components/Sidebar.tsx`

Add the "Trends" entry in the ANALYTICS sidebar group and register its icon.

- [ ] **Step 1: Add `"trends"` to `IconKey` in `nav-config.ts`**

The current `IconKey` type (lines 3–12) ends with `"scheduled-reports"`. Extend it:

```ts
export type IconKey =
  | "dashboard"
  | "classes"
  | "notifications"
  | "users"
  | "academic-years"
  | "exams"
  | "reports"
  | "intelligence"
  | "trends"
  | "scheduled-reports";
```

- [ ] **Step 2: Insert the "Trends" nav item in the ANALYTICS group**

In the `adminNav` array, the ANALYTICS group currently has three items: Reports, Intelligence, Scheduled Reports. Insert the Trends item between Intelligence and Scheduled Reports:

```ts
{
  label: "ANALYTICS",
  items: [
    {
      href: "/admin/reports",
      label: "Reports",
      iconKey: "reports",
      isActive: (p) => p.startsWith("/admin/reports"),
    },
    {
      href: "/admin/intelligence",
      label: "Intelligence",
      iconKey: "intelligence",
      isActive: (p) => p.startsWith("/admin/intelligence"),
    },
    {
      href: "/admin/trends",
      label: "Trends",
      iconKey: "trends",
      isActive: (p) => p.startsWith("/admin/trends"),
    },
    {
      href: "/admin/scheduled-reports",
      label: "Scheduled Reports",
      iconKey: "scheduled-reports",
      isActive: (p) => p.startsWith("/admin/scheduled-reports"),
    },
  ],
},
```

- [ ] **Step 3: Add `IconTrendingUp` to `Sidebar.tsx` after the `IconBrain` function**

`IconBrain` ends at line 89. Insert the new function immediately after it (before `IconLogout`):

```ts
function IconTrendingUp() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
      <polyline points="17 6 23 6 23 12" />
    </svg>
  );
}
```

- [ ] **Step 4: Register the icon in `ICON_MAP`**

`ICON_MAP` (around line 119) currently ends with `"scheduled-reports": <IconClock />`. Add the new entry:

```ts
const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard:          <IconDashboard />,
  classes:            <IconClasses />,
  notifications:      <IconNotifications />,
  users:              <IconUsers />,
  "academic-years":   <IconCalendar />,
  exams:              <IconExams />,
  reports:            <IconReports />,
  intelligence:       <IconBrain />,
  trends:             <IconTrendingUp />,
  "scheduled-reports": <IconClock />,
};
```

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/nav-config.ts src/components/Sidebar.tsx
git commit -m "feat(nav): add Trends sidebar entry and IconTrendingUp"
```

---

### Task 5: `/admin/trends` server component page

**Files:**
- Create: `src/app/(admin)/admin/trends/page.tsx`

This is the final piece. A pure server component — no `"use client"` — that authenticates, fetches via `getInstitutionTrends`, then renders the two-zone layout.

**Trend arrow logic:** uses `computeSlope` (from `src/lib/analytics/computeSlope.ts`) on the sequence of non-null values for each metric. An arrow renders only when ≥ 3 non-null points exist for that metric. `TREND_SLOPE_THRESHOLD = 2` (already defined in `computeSlope.ts`).

**"Current year" rule:** the most recent `TrendDataPoint` where `activeExamCount > 0`, walking backwards through the sorted array.

- [ ] **Step 1: Create `src/app/(admin)/admin/trends/page.tsx`**

```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { getInstitutionTrends } from "@/lib/analytics/getAnalytics";
import { computeSlope, TREND_SLOPE_THRESHOLD } from "@/lib/analytics/computeSlope";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";
import type { TrendDataPoint } from "@/lib/analytics/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

type TrendDir = "up" | "down" | "stable" | "none";

function trendDir(values: (number | null)[]): TrendDir {
  const nonNull = values.filter((v): v is number => v !== null);
  if (nonNull.length < 3) return "none";
  const slope = computeSlope(nonNull);
  if (slope > TREND_SLOPE_THRESHOLD)  return "up";
  if (slope < -TREND_SLOPE_THRESHOLD) return "down";
  return "stable";
}

function TrendArrow({ dir }: { dir: TrendDir }) {
  if (dir === "none")   return null;
  if (dir === "up")     return <span className="text-green-600 dark:text-green-400 font-semibold ml-1">↑</span>;
  if (dir === "down")   return <span className="text-red-600 dark:text-red-400 font-semibold ml-1">↓</span>;
  return <span className="text-slate-400 font-semibold ml-1">→</span>;
}

function fmtPct(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)}%`;
}

function cellPct(v: number | null): string {
  if (v === null) return "—";
  if (v === 0)    return "0%";
  return `${v.toFixed(1)}%`;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function TrendsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const { dataPoints, yearsWithData } = await getInstitutionTrends({ type: "institution" });

  if (yearsWithData === 0) {
    return (
      <div className="space-y-6 max-w-3xl">
        <h1 className="page-title">Trends</h1>
        <Card>
          <CardBody>
            <EmptyState
              icon={
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                  <polyline points="17 6 23 6 23 12" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              }
              title="No trend data yet"
              message="Trends will appear once students complete exams."
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  // Current year = most recent point with real activity
  const currentPoint = [...dataPoints].reverse().find((d) => d.activeExamCount > 0)!;

  // Trend directions (computed from full history, not just current)
  const passRateDir = trendDir(dataPoints.map((d) => d.passRate));
  const avgScoreDir = trendDir(dataPoints.map((d) => d.avgScore));
  const pubRateDir  = trendDir(dataPoints.map((d) => d.publicationRate));

  return (
    <div className="space-y-6">
      <h1 className="page-title">Trends</h1>

      {/* Zone 1: Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardBody>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">Pass Rate</p>
            <div className="flex items-baseline">
              <span className="text-2xl font-bold text-slate-900 dark:text-zinc-100">
                {fmtPct(currentPoint.passRate)}
              </span>
              <TrendArrow dir={passRateDir} />
            </div>
            <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">{currentPoint.yearLabel}</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">Avg Score</p>
            <div className="flex items-baseline">
              <span className="text-2xl font-bold text-slate-900 dark:text-zinc-100">
                {fmtPct(currentPoint.avgScore)}
              </span>
              <TrendArrow dir={avgScoreDir} />
            </div>
            <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">{currentPoint.yearLabel}</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">Publication Rate</p>
            <div className="flex items-baseline">
              <span className="text-2xl font-bold text-slate-900 dark:text-zinc-100">
                {fmtPct(currentPoint.publicationRate)}
              </span>
              <TrendArrow dir={pubRateDir} />
            </div>
            <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">{currentPoint.yearLabel}</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">Exams Delivered</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-zinc-100">
              {currentPoint.examVolume}
            </p>
            <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
              {currentPoint.yearLabel} · descriptive
            </p>
          </CardBody>
        </Card>
      </div>

      {/* Zone 2: History table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-zinc-700">
                {[
                  "Academic Year",
                  "Exams Delivered",
                  "Active Exams",
                  "Pass Rate",
                  "Avg Score",
                  "Publication Rate",
                ].map((h) => (
                  <th
                    key={h}
                    className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-zinc-800">
              {dataPoints.map((pt) => (
                <tr
                  key={pt.yearLabel}
                  className="hover:bg-slate-50 dark:hover:bg-zinc-700/30 transition-colors"
                >
                  <td className="px-4 py-3 font-medium text-slate-800 dark:text-zinc-200">
                    {pt.yearLabel}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-zinc-300">
                    {pt.examVolume === 0 ? "0" : pt.examVolume}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-zinc-400">
                    {pt.activeExamCount}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-zinc-300">
                    {cellPct(pt.passRate)}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-zinc-300">
                    {cellPct(pt.avgScore)}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-zinc-300">
                    {cellPct(pt.publicationRate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 3: Run the full test suite**

```bash
npm test
```

Expected: all tests pass (226+ including the 12 new builder tests).

- [ ] **Step 4: Commit**

```bash
git add src/app/(admin)/admin/trends/page.tsx
git commit -m "feat(trends): add /admin/trends server page with summary cards and history table"
```

---

## Self-Review

### Spec coverage

| Spec requirement | Task |
|---|---|
| 5 new types in `types.ts` | Task 1 |
| `buildInstitutionTrends` pure builder | Task 2 |
| Facade `getInstitutionTrends` export | Task 3 |
| `"trends"` added to `IconKey` | Task 4 |
| Nav item between Intelligence and Scheduled Reports | Task 4 |
| `IconTrendingUp` SVG in Sidebar | Task 4 |
| `/admin/trends/page.tsx` server component | Task 5 |
| Two-zone layout (cards + table) | Task 5 |
| Current year = latest with `activeExamCount > 0` | Task 5 |
| Trend arrows via `computeSlope`, ≥ 3 points | Task 5 |
| Exam volume labeled descriptive, no arrow | Task 5 |
| `null` → "—", `0` → "0%" cell distinction | Task 5 |
| Empty state when `yearsWithData === 0` | Task 5 |
| No schema changes, no new dependencies | All tasks ✓ |

### Placeholder scan

No placeholders. Every code block is complete and executable.

### Type consistency

- `TrendAttemptRaw` defined in Task 1, used correctly in Task 2 builder and Task 3 facade.
- `TrendExamRaw` defined in Task 1, constructed in Task 3 facade via `.map()`, accepted by builder.
- `AcademicYearRaw` defined in Task 1, constructed in Task 3 facade.
- `TrendDataPoint` defined in Task 1, returned by builder, consumed by Task 5 page.
- `InstitutionTrendsResult` defined in Task 1, returned by builder and facade, destructured in page.
- `buildInstitutionTrends` signature in Task 2 matches import in Task 3.
- `getInstitutionTrends` signature in Task 3 matches import in Task 5.
- `computeSlope` and `TREND_SLOPE_THRESHOLD` imported from `@/lib/analytics/computeSlope` in Task 5 — these exist from Phase 3.3a.
