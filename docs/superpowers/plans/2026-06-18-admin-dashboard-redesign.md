# Admin Dashboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the admin dashboard from a data aggregator into a composition layer that surfaces Intelligence (3.4), Predictions (3.5), and Trends (3.3) alongside lean operational KPI cards.

**Architecture:** Surgical edit of a single file (`src/app/(admin)/admin/page.tsx`). Remove 6 Prisma queries and 5 JSX widget sections; replace with 5 analytics facade calls and 3 new display sections. All analytics logic already exists — the dashboard is purely a composition surface. YearSwitcher remains but is scoped only to KPI cards and Recent Submissions.

**Tech Stack:** Next.js 14 App Router (server component), TypeScript, Tailwind CSS, Prisma 5, Vitest 1.6.0 (`npm test` = Vitest run, 302 tests currently).

---

## File Map

| File | Action |
|---|---|
| `src/app/(admin)/admin/page.tsx` | Modify — all changes |

No other files are touched.

**Components used as-is (no changes):**
- `src/components/InsightsPanel.tsx`
- `src/components/PredictionsPanel.tsx`

**Analytics facades used (already exist):**
- `src/lib/analytics/getAnalytics.ts` — `getStudentRisk`, `getTopicMastery`, `getExamQuality`, `getInstitutionTrends`, `getPublicationStats`
- `src/lib/insights/buildInsights.ts` — `buildInsights`
- `src/lib/predictions/buildPredictions.ts` — `buildPredictions`

---

### Task 1: Strip low-value widgets and simplify KPI row

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

Context: The current file has 16 Prisma queries and 8 rendered sections. This task cuts it to 8 queries and 2 sections (KPI + Recent Submissions). After this task the dashboard compiles and renders correctly — just leaner. Task 2 adds the institution-wide data; Task 3 adds the new panels.

- [ ] **Step 1: Remove unused imports**

At the top of `src/app/(admin)/admin/page.tsx`, delete these two lines:

```tsx
import { Badge } from "@/components/ui/Badge";
import { AnimatedBar } from "@/components/AnimatedBar";
```

(`Badge` was only used in Spotlight Issues. `AnimatedBar` was only used in Score Distribution, Exam Status, and Faculty Activity — all being removed.)

- [ ] **Step 2: Delete the PassRateTrendChart component**

Find and delete the entire inline component block that starts with:

```tsx
// ── Trend chart ───────────────────────────────────────────────

type TrendPoint = { label: string; passRate: number | null; failRate: number | null };

function PassRateTrendChart({ points }: { points: TrendPoint[] }) {
```

Delete from that comment line through the closing `}` of `PassRateTrendChart` (about 73 lines, ending before `// ── Helpers`).

- [ ] **Step 3: Delete the audit log helpers**

After the `subLine` declaration and before `// ── JSX`, find and delete these three blocks:

```ts
const ACTION_LABEL: Record<string, string> = {
  RESULT_PUBLISHED:  "published results",
  QUESTIONS_SAVED:   "saved questions",
  EXPORT_DOWNLOADED: "downloaded",
};

function parseMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; }
}

function activityTarget(log: {
  action: string; entityType: string; entityId: string; metadata: string | null;
}): string {
  const meta = parseMeta(log.metadata);
  if ((log.action === "RESULT_PUBLISHED" || log.action === "QUESTIONS_SAVED") && meta.examTitle) {
    return `"${meta.examTitle as string}"`;
  }
  if (log.action === "EXPORT_DOWNLOADED") return `${log.entityId} CSV`;
  return `${log.entityType} ${log.entityId.slice(0, 8)}`;
}
```

- [ ] **Step 4: Replace the Promise.all with a slimmed version**

Find the entire `const [...] = await Promise.all([...])` block (currently 16 destructured names). Replace it completely with:

```ts
const [
  facultyCount,
  studentCount,
  classCount,
  activeExamCount,
  submittedCount,
  publishedPassingTotal,
  publishedPassingPassed,
  recentSubmissions,
] = await Promise.all([
  prisma.facultyProfile.count({
    where: isFiltered ? { classes: { some: clyw } } : {},
  }),
  prisma.studentProfile.count({
    where: isFiltered ? { enrollments: { some: { class: clyw } } } : {},
  }),
  prisma.class.count({ where: clyw }),
  prisma.exam.count({
    where: { status: { in: ["PUBLISHED", "CLOSED"] as const }, ...exyw },
  }),
  prisma.examAttempt.count({ where: { status: "SUBMITTED", ...atyw } }),
  prisma.examAttempt.count({
    where: { status: "SUBMITTED", percent: { not: null }, ...atyw },
  }),
  prisma.examAttempt.count({
    where: { status: "SUBMITTED", percent: { not: null }, passed: true, ...atyw },
  }),
  prisma.examAttempt.findMany({
    where: { status: "SUBMITTED", ...atyw },
    orderBy: { enteredAt: "desc" },
    take: 3,
    select: {
      id: true,
      percent: true,
      enteredAt: true,
      student: { select: { firstName: true, lastName: true } },
      exam: { select: { title: true, class: { select: { code: true } } } },
    },
  }),
]);
```

- [ ] **Step 5: Replace the derived values block**

Find the `// ── Derived values ──` section. Delete everything in it and replace with only:

```ts
const publishedPassingRate =
  publishedPassingTotal === 0
    ? null
    : Math.round((publishedPassingPassed / publishedPassingTotal) * 100);

const firstName = user.firstName ?? user.email.split("@")[0];
const now = new Date();
const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });
const subLine = isFiltered
  ? `${dateLabel} · Viewing ${ay}`
  : `${dateLabel}${activeYear ? ` · ${activeYear.label} Active` : ""}`;
```

Variables deleted: `facultyActivityMap`, `facultyActivity`, `statusMap`, `draftCount`, `publishedCount`, `closedCount`, `maxStatusCount`, `publishedPassingRate` (old version), `pfPassCount`, `pfFailCount`, `scoreBands`, `maxBandCount`, `trendPoints`.

- [ ] **Step 6: Remove the three widget JSX sections**

Inside the JSX `return (...)`, delete these three blocks entirely:

**Block 1** — the charts grid (find by its comment and outer div):
```tsx
{/* Charts — trend only shown for "All Years" */}
<div className={`grid grid-cols-1 ${!isFiltered ? "sm:grid-cols-2" : ""} gap-4 animate-fade-up`} ...>
  ...
</div>
```

**Block 2** — Recent Activity card (find by its comment):
```tsx
{/* Recent Activity */}
<div className="animate-fade-up" ...>
  <Card>
    <CardHeader><h2 className="card-title">Recent Activity</h2></CardHeader>
    ...
  </Card>
</div>
```

**Block 3** — the 3-column grid (find by its comment):
```tsx
{/* Faculty Activity + Exam Status + Spotlight Issues */}
<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
  ...
</div>
```

After deletion, the JSX return contains: Header + YearSwitcher, KPI cards grid, Recent Submissions card. Nothing else.

- [ ] **Step 7: Update the KPI row**

**7a — Remove the "Published Results" StatCard.** Find and delete the entire `<div className="animate-fade-up" style={{ animationDelay: "280ms" }}>` block that contains `label="Published Results"`.

**7b — Update the "Exams" card to "Active Exams".** Find the StatCard with `label="Exams"` and update it:

```tsx
// BEFORE:
<StatCard
  icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
  metric={examCount.toString()}
  label="Exams"
  context={`${draftCount} draft · ${publishedCount} published · ${closedCount} closed`}
  iconColor="neutral"
/>

// AFTER:
<StatCard
  icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
  metric={activeExamCount.toString()}
  label="Active Exams"
  context="Published + closed"
  iconColor="neutral"
/>
```

**7c — Update the "Submitted" card metric variable.** The old query was named `pendingCount`; the new one is `submittedCount`. Find:
```tsx
metric={pendingCount.toString()}
```
Replace with:
```tsx
metric={submittedCount.toString()}
```

- [ ] **Step 8: Verify**

```bash
npm test
```
Expected output:
```
Test Files  28 passed (28)
      Tests 302 passed (302)
```

- [ ] **Step 9: Commit**

```bash
git add src/app/(admin)/admin/page.tsx
git commit -m "refactor(dashboard): strip low-value widgets and simplify KPI row"
```

---

### Task 2: Wire institution-wide analytics data

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

Context: Add 5 analytics facade calls to the existing `Promise.all`, add the derived `bundle`, `insights`, and `predictions` values. Data is fetched here but not yet rendered — JSX changes happen in Task 3. Note: after this task TypeScript may show "unused variable" warnings for `bundle`, `insights`, `predictions`, `riskReport`, etc. This is expected and resolved in Task 3.

- [ ] **Step 1: Add analytics imports**

Add the following imports after the existing import block (after `import { YearSwitcher } from "./YearSwitcher";`):

```ts
import { getStudentRisk, getTopicMastery, getExamQuality, getInstitutionTrends, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import { buildPredictions } from "@/lib/predictions/buildPredictions";
import type { AnalyticsBundle } from "@/lib/insights/types";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { PredictionsPanel } from "@/components/PredictionsPanel";
```

- [ ] **Step 2: Extend Promise.all with institution-wide queries**

Replace the 8-entry `Promise.all` from Task 1 with a 13-entry version. Add 5 new entries at the end of both the destructuring and the call array:

```ts
const [
  facultyCount,
  studentCount,
  classCount,
  activeExamCount,
  submittedCount,
  publishedPassingTotal,
  publishedPassingPassed,
  recentSubmissions,
  riskReport,
  mastery,
  qualityResults,
  trends,
  publication,
] = await Promise.all([
  prisma.facultyProfile.count({
    where: isFiltered ? { classes: { some: clyw } } : {},
  }),
  prisma.studentProfile.count({
    where: isFiltered ? { enrollments: { some: { class: clyw } } } : {},
  }),
  prisma.class.count({ where: clyw }),
  prisma.exam.count({
    where: { status: { in: ["PUBLISHED", "CLOSED"] as const }, ...exyw },
  }),
  prisma.examAttempt.count({ where: { status: "SUBMITTED", ...atyw } }),
  prisma.examAttempt.count({
    where: { status: "SUBMITTED", percent: { not: null }, ...atyw },
  }),
  prisma.examAttempt.count({
    where: { status: "SUBMITTED", percent: { not: null }, passed: true, ...atyw },
  }),
  prisma.examAttempt.findMany({
    where: { status: "SUBMITTED", ...atyw },
    orderBy: { enteredAt: "desc" },
    take: 3,
    select: {
      id: true,
      percent: true,
      enteredAt: true,
      student: { select: { firstName: true, lastName: true } },
      exam: { select: { title: true, class: { select: { code: true } } } },
    },
  }),
  getStudentRisk({ type: "institution" }),
  getTopicMastery({ type: "institution" }),
  getExamQuality({ type: "institution" }),
  getInstitutionTrends(),
  getPublicationStats({ type: "institution" }),
]);
```

- [ ] **Step 3: Add analytics derived values**

After the `subLine` declaration, add:

```ts
const bundle: AnalyticsBundle = {
  risk:        riskReport,
  mastery,
  quality:     qualityResults,
  trends,
  publication,
};
const insights    = buildInsights({ scope: { type: "institution" }, bundle });
const predictions = buildPredictions(trends);
```

- [ ] **Step 4: Verify**

```bash
npm test
```
Expected: 302 tests passing, 0 failures.

- [ ] **Step 5: Commit**

```bash
git add src/app/(admin)/admin/page.tsx
git commit -m "feat(dashboard): wire institution-wide analytics data"
```

---

### Task 3: Add TrendSnapshot, Intelligence Feed, and compose final layout

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

Context: Define the `TrendSnapshot` inline component, add `Link` import, and insert all three new analytical sections into the JSX between the KPI row and Recent Submissions.

Section order (top to bottom):
```
KPI cards
Intelligence Feed (InsightsPanel + "View Intelligence →")
Trend Snapshot (TrendSnapshot)
Prediction Snapshot (PredictionsPanel)
Recent Submissions
```

- [ ] **Step 1: Add Link import**

Add to the imports at the top of the file:

```ts
import Link from "next/link";
```

- [ ] **Step 2: Define TrendSnapshot component**

After the `relativeTime` helper function and before `export default async function AdminDashboard`, insert the following component:

```tsx
function TrendSnapshot({ trends }: { trends: InstitutionTrendsResult }) {
  const activePoints = trends.dataPoints
    .filter((p) => p.activeExamCount > 0)
    .sort((a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime())
    .slice(-3);

  if (activePoints.length < 2) {
    return (
      <Card>
        <CardHeader><h2 className="card-title">Academic Trend</h2></CardHeader>
        <CardBody>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Not enough historical data to show trend direction yet.
          </p>
          <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            Requires at least 2 academic years with activity.
          </p>
        </CardBody>
      </Card>
    );
  }

  const first = activePoints[0];
  const last  = activePoints[activePoints.length - 1];
  // passRate is always a number (not null) when activeExamCount > 0 — guaranteed by buildInstitutionTrends
  const direction =
    last.passRate! > first.passRate! ? "↗ Improving"
    : last.passRate! < first.passRate! ? "↘ Declining"
    : "→ Stable";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <h2 className="card-title">Academic Trend</h2>
          <span className="text-sm font-medium text-slate-600 dark:text-zinc-400">{direction}</span>
        </div>
      </CardHeader>
      <CardBody>
        <div className="space-y-2">
          {activePoints.map((p, i) => (
            <div key={p.yearLabel} className="flex items-center justify-between">
              <span className="text-sm text-slate-600 dark:text-zinc-400">{p.yearLabel}</span>
              <span className={`text-sm font-semibold tabular-nums ${
                i === activePoints.length - 1
                  ? "text-slate-900 dark:text-zinc-100"
                  : "text-slate-500 dark:text-zinc-400"
              }`}>
                {p.passRate !== null ? `${Math.round(p.passRate)}%` : "—"}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-zinc-800">
          <Link
            href="/admin/trends"
            className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            View Trends →
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
```

- [ ] **Step 3: Insert the three new sections into JSX**

In the JSX `return (...)` inside `AdminDashboard`, after the closing `</div>` of the KPI cards grid and before the `{/* Recent Submissions */}` block, insert:

```tsx
{/* Intelligence Feed */}
<div className="animate-fade-up" style={{ animationDelay: "320ms" }}>
  <InsightsPanel
    insights={insights.slice(0, 5)}
    scope={{ type: "institution" }}
    showEmptyState={true}
  />
  <div className="mt-2 text-right">
    <Link
      href="/admin/intelligence"
      className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
    >
      View Intelligence →
    </Link>
  </div>
</div>

{/* Trend Snapshot */}
<div className="animate-fade-up" style={{ animationDelay: "360ms" }}>
  <TrendSnapshot trends={trends} />
</div>

{/* Prediction Snapshot */}
<div className="animate-fade-up" style={{ animationDelay: "400ms" }}>
  <PredictionsPanel predictions={predictions} />
</div>
```

- [ ] **Step 4: Verify**

```bash
npm test
```
Expected: 302 tests passing, 0 failures.

- [ ] **Step 5: Commit**

```bash
git add src/app/(admin)/admin/page.tsx
git commit -m "feat(dashboard): add intelligence feed, trend snapshot, prediction snapshot"
```
