# Admin Dashboard Redesign — Design Spec

**Date:** 2026-06-18
**Status:** Approved

---

## Overview

Transform the admin dashboard from a data aggregator into a composition layer over three analytical systems built in Phases 3.3–3.5. The dashboard shifts from:

> "What data exists in the system?"

to:

> "What requires the administrator's attention today?"

This is not a system expansion. It is an exposure change — surfacing existing capability in a better surface. No new analytics logic is introduced.

---

## Scope

**In scope:**
- Remove 5 low-value widgets (Score Distribution, Exam Status, Faculty Activity, Recent Activity, Spotlight Issues)
- Add 3 analytical sections (InsightsPanel, TrendSnapshot, PredictionsPanel)
- Restructure KPI row (6 cards, remove Published Results, rename Exams → Active Exams)
- Scope YearSwitcher correctly (KPI + Submissions only)
- Reduce Recent Submissions from 5 → 3 rows
- Clean up now-unused Prisma queries, derived values, and helper functions

**Explicitly out of scope:**
- Quick Actions section (deferred — evaluate after usage patterns are established)
- New analytics logic or rules
- Layout restructuring beyond section order (two-column, sidebar, etc.)
- Changes to InsightsPanel, PredictionsPanel, or any component outside `page.tsx`

---

## Approach

**Surgical edit (Approach A).** All changes are made inside `src/app/(admin)/admin/page.tsx`. No new files are created. The existing analytics facade functions and pre-built UI components (`InsightsPanel`, `PredictionsPanel`) are wired in directly.

The page becomes a pure composition layer:

```
Data → Facade → Panel → Page composition
```

---

## Section 1 — Data Layer

### YearSwitcher scoping

The YearSwitcher remains. It only affects year-filtered sections:

| Section             | YearSwitcher affects? |
|---------------------|-----------------------|
| KPI Cards           | ✅ Yes                |
| Recent Submissions  | ✅ Yes                |
| Intelligence Feed   | ❌ No                 |
| Trend Snapshot      | ❌ No                 |
| Prediction Snapshot | ❌ No                 |

The `subLine` under the dashboard header already communicates scope:  
`"Thursday, June 18 · Viewing AY 2025–2026"` or `"Thursday, June 18 · AY 2025–2026 Active"`.

No additional "Operational Metrics for AY…" label is needed.

### Queries removed

| Query | Reason |
|---|---|
| `examGroups` (groupBy status) | Fed Exam Status widget — removed |
| `allClasses` findMany | Fed Faculty Activity widget — removed |
| `examsWithNoQuestions`, `classesWithNoExams` | Fed Spotlight Issues — removed |
| `submittedAttempts` findMany | Fed Score Distribution — removed |
| `recentActivity` auditLog findMany | Fed Recent Activity — removed |
| `yearlyData` | Fed PassRateTrendChart — TrendSnapshot uses `getInstitutionTrends()` instead |

### Queries kept (year-filtered)

- `facultyCount`, `studentCount`, `classCount` — unchanged
- `activeExamCount` — **new**: replaces old `examCount` + `examGroups`. Definition: `prisma.exam.count({ where: { status: { in: ["PUBLISHED", "CLOSED"] }, ...exyw } })`. "Active" = exams students can or have interacted with (published or closed, not draft). This aligns with the "active exam" definition used in Trends (3.3), Insights (3.4), and Predictions (3.5).
- `submittedCount` (was `pendingCount`) — unchanged count query
- `publishedPassingTotal`, `publishedPassingPassed` — unchanged, powers Pass Rate KPI
- `recentSubmissions` — kept, `take` reduced from 5 → 3

### Queries added (institution-wide, no year filter)

```ts
getStudentRisk({ type: "institution" })
getTopicMastery({ type: "institution" })
getExamQuality({ type: "institution" })
getInstitutionTrends()
getPublicationStats({ type: "institution" })
```

### Derived values after await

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
const publishedPassingRate =
  publishedPassingTotal === 0
    ? null
    : Math.round((publishedPassingPassed / publishedPassingTotal) * 100);
```

**Naming note:** `publishedPassingRate` (student performance) and `publication.publicationRate` (result release efficiency) are distinct concepts. UI labels must keep them distinct — "Pass Rate" vs "Publication Rate" — to avoid interpretation confusion.

### Derived variables removed

These variables are derived from removed queries and must be deleted along with them:

| Variable | Source |
|---|---|
| `trendPoints` | derived from `yearlyData` |
| `statusMap`, `draftCount`, `publishedCount`, `closedCount`, `maxStatusCount` | derived from `examGroups` |
| `facultyActivityMap`, `facultyActivity` | derived from `allClasses` |
| `pfPassCount`, `pfFailCount`, `scoreBands`, `maxBandCount` | derived from `submittedAttempts` findMany |

### Helpers removed

`ACTION_LABEL`, `parseMeta`, `activityTarget` — only used by Recent Activity feed. Deleted entirely.

`PassRateTrendChart` — inline SVG component at top of file. Deleted entirely.

---

## Section 2 — UI Layout

### Final section order

```
Header + YearSwitcher

[KPI Cards]              — year-filtered operational truth

[Intelligence Feed]      — diagnosis: what is wrong (institution-wide)

[Trend Snapshot]         — history: what happened (institution-wide)
                           (context that makes predictions interpretable)

[Prediction Snapshot]    — forecast: where things are going (institution-wide)

[Recent Submissions]     — live activity: what just happened (year-filtered)
```

Semantic ordering: diagnosis → historical context → forecast → live activity.

### KPI Row

6 cards. Grid stays `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`; the final row holds 2 cards on a 4-column grid.

| Card | Change |
|---|---|
| Total Students | Unchanged |
| Faculty | Unchanged |
| Classes | Unchanged |
| **Active Exams** | Renamed from "Exams"; new count query; context: `"Published + closed"` |
| Submitted | Unchanged |
| Pass Rate | Unchanged |
| ~~Published Results~~ | **Removed** — already expressed in publication insights and publication rate |

### Intelligence Feed

Renders `<InsightsPanel>` with institution scope and `showEmptyState={true}`.

Capped at 5 insights on the dashboard: the page passes `insights.slice(0, 5)`. `buildInsights` already sorts by priority descending, so the top 5 most important insights are shown.

A `"View Intelligence →"` link to `/admin/intelligence` is rendered in the page JSX adjacent to (below) the `InsightsPanel` — not inside the component. It is a plain text link with an arrow, consistent with TrendSnapshot's `"View Trends →"`.

### Trend Snapshot

New **inline component** defined in `page.tsx` — not extracted to a separate file (no reuse benefit; extracting adds indirection for a component that will only ever appear here).

**Props:** `{ trends: InstitutionTrendsResult }`

**Algorithm:**
1. Filter `trends.dataPoints` to `activeExamCount > 0`
2. Sort chronologically by `startsOn` (already guaranteed by `buildInstitutionTrends`, but enforced here defensively)
3. Take last 3 (`.slice(-3)`)
4. Derive direction from `first.passRate` vs `last.passRate` of the shown points:
   - `last > first` → `↗ Improving`
   - `last < first` → `↘ Declining`
   - equal → `→ Stable`
   - **Null safety:** `passRate` is always a number (not null) when `activeExamCount > 0` — this is guaranteed by `buildInstitutionTrends`. No null guard is needed for the direction comparison. Do not add one; it would be dead code that misleads future readers.

**Year label:** Use `p.yearLabel` directly from `TrendDataPoint` — do not compute from `startsOn`. The `yearLabel` field already exists on `InstitutionTrendsResult.dataPoints` and reflects the institution's actual academic year labeling.

**Rendered output:**
```
Pass Rate Trend        ↗ Improving

AY 2023-2024    62%
AY 2024-2025    66%
AY 2025-2026    71%   ← most recent

View Trends →
```

**Empty state** (fewer than 2 active data points):
```
Not enough historical data to show trend direction yet.
Requires at least 2 academic years with activity.
```

No numeric placeholders. No dead card with zero rows.

**Link:** `"View Trends →"` to `/admin/trends`.

### Prediction Snapshot

Renders `<PredictionsPanel predictions={predictions} />` — unchanged. No wrapper needed; the component already handles null forecasts gracefully.

### Recent Submissions

Unchanged except `take: 3` (was 5). Table structure, columns, and `relativeTime` helper all stay the same.

---

## File Map

| File | Action | Change |
|---|---|---|
| `src/app/(admin)/admin/page.tsx` | **Modify** | All changes — see above |

No other files are touched. `InsightsPanel` and `PredictionsPanel` are used as-is.

---

## What Is Not Changed

- `src/components/InsightsPanel.tsx` — no changes
- `src/components/PredictionsPanel.tsx` — no changes
- `src/lib/analytics/` — no changes
- `src/lib/insights/` — no changes
- `src/lib/predictions/` — no changes
- `src/app/(admin)/admin/YearSwitcher.tsx` — no changes
- All Prisma schema, API routes, and other pages — untouched

---

## Security

- No new data exposed beyond what already appears on the existing intelligence page
- `buildInsights` and `buildPredictions` never expose `correctChoice`, `passwordHash`, student PII, or answer keys (enforced by existing layer constraints)
- Admin role check (`user.role !== "ADMIN"`) already present in the page — no changes needed
- Year-filtered queries remain bounded to the same `exyw`/`atyw`/`clyw` scope fragments already in use
