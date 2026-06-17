# Phase 3.5 — Predictive Analytics Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a deterministic forecasting layer that reads institution-level trend data and projects pass rate, average score, and publication rate one term forward.

**Architecture:** Pure-function builder `buildPredictions` reads `InstitutionTrendsResult`, applies OLS slope extrapolation (reusing existing `computeSlope`), and returns a `PredictionBundle`. A new `PredictionsPanel` server component renders three forecast cards on the admin intelligence page, below the existing `InsightsPanel`.

**Tech Stack:** TypeScript, Next.js 14 App Router, Tailwind CSS, Vitest 1.6.0 (`npm test` = `vitest run`)

---

## File Map

| File | Action | Purpose |
|---|---|---|
| `src/lib/predictions/types.ts` | Create | `ForecastConfidence`, `ForecastPoint`, `PredictionBundle` |
| `src/lib/predictions/buildPredictions.ts` | Create | Pure forecast builder + `forecastSeries` helper |
| `src/lib/predictions/__tests__/buildPredictions.test.ts` | Create | Full TDD test suite (16 tests) |
| `src/components/PredictionsPanel.tsx` | Create | Server component — 3 forecast cards |
| `src/app/(admin)/admin/intelligence/page.tsx` | Modify | Import + call `buildPredictions`, render `PredictionsPanel` |

---

## Task 1: Types

**Files:**
- Create: `src/lib/predictions/types.ts`

- [ ] **Step 1: Create the types file**

```ts
// src/lib/predictions/types.ts

export type ForecastConfidence = "low" | "moderate" | "high";

export type ForecastPoint = {
  value:        number;            // projected next-term value, clamped [0, 100], rounded to 1 decimal
  lastObserved: number;            // last active data point — comparison anchor, rounded to 1 decimal
  confidence:   ForecastConfidence;
  basis:        number;            // active data points used for extrapolation
};

export type PredictionBundle = {
  activeYears:              number;           // data points with activeExamCount > 0
  passRateForecast:         ForecastPoint | null;
  avgScoreForecast:         ForecastPoint | null;
  publicationRateForecast:  ForecastPoint | null;
};
```

- [ ] **Step 2: Run `npm test` to confirm no regressions (284 tests passing)**

Run: `npm test`
Expected: all tests pass

- [ ] **Step 3: Commit**

```bash
git add src/lib/predictions/types.ts
git commit -m "feat(predictions): add PredictionBundle and ForecastPoint types"
```

---

## Task 2: `buildPredictions` pure builder (TDD)

**Files:**
- Create: `src/lib/predictions/__tests__/buildPredictions.test.ts`
- Create: `src/lib/predictions/buildPredictions.ts`

**Background:** `computeSlope` at `src/lib/analytics/computeSlope.ts` computes OLS linear regression over an array of numbers with implicit indices `[0..n-1]`. It returns the slope (change per step). `InstitutionTrendsResult` is in `src/lib/analytics/types.ts` — it has `dataPoints: TrendDataPoint[]` (sorted by `startsOn` ascending) and `yearsWithData: number`. Each `TrendDataPoint` has `activeExamCount`, `passRate`, `avgScore`, `publicationRate` (all nullable).

- [ ] **Step 1: Write the test file**

```ts
// src/lib/predictions/__tests__/buildPredictions.test.ts
import { describe, it, expect } from "vitest";
import { buildPredictions } from "../buildPredictions";
import type { InstitutionTrendsResult, TrendDataPoint } from "@/lib/analytics/types";

function makePoint(
  passRate: number | null,
  avgScore: number | null = null,
  publicationRate: number | null = null,
  activeExamCount = 1,
): TrendDataPoint {
  return {
    yearLabel:       "2020",
    startsOn:        new Date("2020-01-01"),
    examVolume:      activeExamCount,
    activeExamCount,
    passRate,
    avgScore,
    publicationRate,
  };
}

function makeTrends(points: TrendDataPoint[]): InstitutionTrendsResult {
  return {
    dataPoints:    points,
    yearsWithData: points.filter((p) => p.activeExamCount > 0).length,
  };
}

describe("buildPredictions", () => {
  describe("insufficient data → all null", () => {
    it("returns all null for 0 active years", () => {
      const result = buildPredictions(makeTrends([]));
      expect(result.activeYears).toBe(0);
      expect(result.passRateForecast).toBeNull();
      expect(result.avgScoreForecast).toBeNull();
      expect(result.publicationRateForecast).toBeNull();
    });

    it("returns all null for 1 active year", () => {
      const result = buildPredictions(makeTrends([makePoint(70)]));
      expect(result.activeYears).toBe(1);
      expect(result.passRateForecast).toBeNull();
    });

    it("returns all null for 2 active years", () => {
      const result = buildPredictions(makeTrends([makePoint(70), makePoint(75)]));
      expect(result.activeYears).toBe(2);
      expect(result.passRateForecast).toBeNull();
    });

    it("skips inactive data points (activeExamCount === 0)", () => {
      const result = buildPredictions(makeTrends([
        makePoint(70, null, null, 0),
        makePoint(75, null, null, 0),
        makePoint(80, null, null, 0),
      ]));
      expect(result.activeYears).toBe(0);
      expect(result.passRateForecast).toBeNull();
    });
  });

  describe("confidence tiers", () => {
    it("returns low confidence for basis === 3", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60), makePoint(70), makePoint(80),
      ]));
      expect(result.passRateForecast?.confidence).toBe("low");
      expect(result.passRateForecast?.basis).toBe(3);
    });

    it("returns moderate confidence for basis === 4", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60), makePoint(65), makePoint(70), makePoint(75),
      ]));
      expect(result.passRateForecast?.confidence).toBe("moderate");
    });

    it("returns moderate confidence for basis === 5", () => {
      const points = [60, 65, 70, 75, 80].map((r) => makePoint(r));
      expect(buildPredictions(makeTrends(points)).passRateForecast?.confidence).toBe("moderate");
    });

    it("returns high confidence for basis >= 6", () => {
      const points = [60, 62, 64, 66, 68, 70].map((r) => makePoint(r));
      expect(buildPredictions(makeTrends(points)).passRateForecast?.confidence).toBe("high");
    });
  });

  describe("projection accuracy", () => {
    it("projects a rising series forward", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60), makePoint(70), makePoint(80),
      ]));
      expect(result.passRateForecast!.value).toBeGreaterThan(80);
    });

    it("projects a declining series forward", () => {
      const result = buildPredictions(makeTrends([
        makePoint(80), makePoint(70), makePoint(60),
      ]));
      expect(result.passRateForecast!.value).toBeLessThan(60);
    });

    it("projects a flat series as stable", () => {
      const result = buildPredictions(makeTrends([
        makePoint(70), makePoint(70), makePoint(70),
      ]));
      expect(result.passRateForecast!.value).toBeCloseTo(70, 1);
    });

    it("clamps ceiling at 100", () => {
      const result = buildPredictions(makeTrends([
        makePoint(94), makePoint(97), makePoint(99),
      ]));
      expect(result.passRateForecast!.value).toBe(100);
    });

    it("clamps floor at 0", () => {
      const result = buildPredictions(makeTrends([
        makePoint(8), makePoint(4), makePoint(1),
      ]));
      expect(result.passRateForecast!.value).toBe(0);
    });
  });

  describe("lastObserved", () => {
    it("equals the last active data point value, rounded to 1 decimal", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60), makePoint(70), makePoint(77.777),
      ]));
      expect(result.passRateForecast!.lastObserved).toBe(77.8);
    });
  });

  describe("independent series", () => {
    it("avgScore basis is lower when some years have null avgScore", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null),
        makePoint(70, 65),
        makePoint(80, 70),
        makePoint(85, 75),
      ]));
      expect(result.passRateForecast?.basis).toBe(4);
      expect(result.avgScoreForecast?.basis).toBe(3);
    });

    it("returns null for a metric with only null values even when activeYears >= 3", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null),
        makePoint(70, null),
        makePoint(80, null),
      ]));
      expect(result.passRateForecast).not.toBeNull();
      expect(result.avgScoreForecast).toBeNull();
    });
  });

  describe("activeYears", () => {
    it("counts only data points with activeExamCount > 0", () => {
      const result = buildPredictions(makeTrends([
        makePoint(70, null, null, 1),
        makePoint(null, null, null, 0),
        makePoint(80, null, null, 1),
      ]));
      expect(result.activeYears).toBe(2);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail (module not found)**

Run: `npm test -- src/lib/predictions/__tests__/buildPredictions.test.ts`
Expected: FAIL — "Cannot find module '../buildPredictions'"

- [ ] **Step 3: Create the implementation**

```ts
// src/lib/predictions/buildPredictions.ts
import { computeSlope } from "@/lib/analytics/computeSlope";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";
import type { ForecastConfidence, ForecastPoint, PredictionBundle } from "./types";

export function buildPredictions(trends: InstitutionTrendsResult): PredictionBundle {
  // Order must derive from startsOn — buildInstitutionTrends guarantees this already
  const active      = trends.dataPoints.filter((p) => p.activeExamCount > 0);
  const activeYears = active.length;

  const passRates = active.map((p) => p.passRate).filter((v): v is number => v !== null);
  const avgScores = active.map((p) => p.avgScore).filter((v): v is number => v !== null);
  const pubRates  = active.map((p) => p.publicationRate).filter((v): v is number => v !== null);

  return {
    activeYears,
    passRateForecast:        forecastSeries(passRates),
    avgScoreForecast:        forecastSeries(avgScores),
    publicationRateForecast: forecastSeries(pubRates),
  };
}

function forecastSeries(values: number[]): ForecastPoint | null {
  if (values.length < 3) return null;

  const slope        = computeSlope(values);
  const lastObserved = values[values.length - 1];
  const raw          = lastObserved + slope;
  const clamped      = Math.max(0, Math.min(100, raw));

  return {
    value:        Math.round(clamped      * 10) / 10,
    lastObserved: Math.round(lastObserved * 10) / 10,
    confidence:   basisToConfidence(values.length),
    basis:        values.length,
  };
}

function basisToConfidence(basis: number): ForecastConfidence {
  if (basis >= 6) return "high";
  if (basis >= 4) return "moderate";
  return "low";
}
```

- [ ] **Step 4: Run tests to verify all 16 pass**

Run: `npm test -- src/lib/predictions/__tests__/buildPredictions.test.ts`
Expected: 16 tests PASS

- [ ] **Step 5: Run full suite to confirm no regressions**

Run: `npm test`
Expected: all tests pass (284 + 16 new = 300)

- [ ] **Step 6: Commit**

```bash
git add src/lib/predictions/__tests__/buildPredictions.test.ts src/lib/predictions/buildPredictions.ts
git commit -m "feat(predictions): add buildPredictions pure builder with tests"
```

---

## Task 3: `PredictionsPanel` component

**Files:**
- Create: `src/components/PredictionsPanel.tsx`

**Background:** Server component (no `"use client"`). Renders three forecast cards — always shown, even when forecast is null. Cards follow Value → Context → Confidence hierarchy. Direction arrow is computed by comparing raw stored values (1-decimal floats), NOT by rounding further to integers. Null state shows the metric name + `predictions.activeYears` to explain what's missing.

- [ ] **Step 1: Create the component**

```tsx
// src/components/PredictionsPanel.tsx
import type { ForecastConfidence, ForecastPoint, PredictionBundle } from "@/lib/predictions/types";

type Props = {
  predictions: PredictionBundle;
};

const CONFIDENCE_BADGE: Record<ForecastConfidence, string> = {
  high:     "bg-green-100 text-green-700",
  moderate: "bg-blue-100 text-blue-700",
  low:      "bg-amber-100 text-amber-700",
};

// Compare the 1-decimal stored values directly (do NOT round to integers before comparing).
// ForecastPoint.value and ForecastPoint.lastObserved are already 1-decimal floats from the builder.
function directionText(forecast: ForecastPoint): string {
  if (forecast.value > forecast.lastObserved)
    return `↑ from ${forecast.lastObserved}% last observed`;
  if (forecast.value < forecast.lastObserved)
    return `↓ from ${forecast.lastObserved}% last observed`;
  return `→ stable at ${forecast.lastObserved}% last observed`;
}

const CARDS: Array<{ label: string; metricName: string; key: keyof PredictionBundle }> = [
  { label: "Projected Pass Rate",        metricName: "Pass rate",        key: "passRateForecast" },
  { label: "Projected Average Score",    metricName: "Average score",    key: "avgScoreForecast" },
  { label: "Projected Publication Rate", metricName: "Publication rate", key: "publicationRateForecast" },
];

export function PredictionsPanel({ predictions }: Props) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-sm font-semibold text-gray-700 mb-3">Predictions</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {CARDS.map(({ label, metricName, key }) => {
          const forecast = predictions[key] as ForecastPoint | null;
          return (
            <div key={label} className="rounded-md border bg-gray-50 p-3">
              <p className="text-xs font-medium text-gray-500 mb-2">{label}</p>
              {forecast ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-semibold text-gray-900">
                      {forecast.value}%
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${CONFIDENCE_BADGE[forecast.confidence]}`}
                    >
                      {forecast.confidence}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">{directionText(forecast)}</p>
                  <p className="mt-0.5 text-xs text-gray-400">
                    Based on {forecast.basis} years of data
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-gray-500">Insufficient data</p>
                  <p className="mt-1 text-xs text-gray-400">
                    {metricName} requires 3 years — {predictions.activeYears} available
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run `npm test` to confirm no regressions**

Run: `npm test`
Expected: all tests pass (300 tests, no new failures)

- [ ] **Step 3: Commit**

```bash
git add src/components/PredictionsPanel.tsx
git commit -m "feat(predictions): add PredictionsPanel server component"
```

---

## Task 4: Wire into admin intelligence page

**Files:**
- Modify: `src/app/(admin)/admin/intelligence/page.tsx`

**Background:** The page already calls `getInstitutionTrends()` and stores the result as `trends` (added in Phase 3.3b, wired in Phase 3.4). `InsightsPanel` already renders at the top. We add two things: a `buildPredictions(trends)` call and a `<PredictionsPanel>` render immediately below `InsightsPanel`. No new Prisma queries needed — `trends` is already available.

Current relevant section of the page:
```ts
import { getStudentRisk, getTopicMastery, getExamQuality, getInstitutionTrends, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import type { AnalyticsBundle } from "@/lib/insights/types";
import { InsightsPanel } from "@/components/InsightsPanel";
// ...
const [riskReport, mastery, qualityResults, trends, publication, allStudents] = await Promise.all([...]);
const bundle: AnalyticsBundle = { risk: riskReport, mastery, quality: qualityResults, trends, publication };
const insights = buildInsights({ scope: { type: "institution" }, bundle });
// JSX: <InsightsPanel ...> then <IntelligenceShell ...>
```

- [ ] **Step 1: Read the current file**

Read `src/app/(admin)/admin/intelligence/page.tsx` to confirm current imports and structure before editing.

- [ ] **Step 2: Add two imports after the existing import block**

Add these two lines immediately after the existing imports:

```ts
import { buildPredictions } from "@/lib/predictions/buildPredictions";
import { PredictionsPanel } from "@/components/PredictionsPanel";
```

- [ ] **Step 3: Add the predictions call after the existing `insights` line**

After the line `const insights = buildInsights(...)`, add:

```ts
const predictions = buildPredictions(trends);
```

- [ ] **Step 4: Render `PredictionsPanel` between `InsightsPanel` and `IntelligenceShell`**

In the JSX, insert `<PredictionsPanel>` immediately after `<InsightsPanel>`:

```tsx
<InsightsPanel insights={insights} scope={{ type: "institution" }} showEmptyState={true} />
<PredictionsPanel predictions={predictions} />
<IntelligenceShell
  riskReport={riskReport}
  mastery={mastery}
  qualityResults={qualityResults}
  allStudents={allStudents}
/>
```

- [ ] **Step 5: Run `npm test` to confirm no regressions**

Run: `npm test`
Expected: all tests pass (300 tests)

- [ ] **Step 6: Commit**

```bash
git add src/app/(admin)/admin/intelligence/page.tsx
git commit -m "feat(admin): wire PredictionsPanel into intelligence page"
```

---

## Self-Review Checklist

**Spec coverage:**
- ✅ `ForecastConfidence`, `ForecastPoint`, `PredictionBundle` types — Task 1
- ✅ `buildPredictions` pure builder — Task 2
- ✅ OLS via `computeSlope`, single-step projection, clamping — Task 2
- ✅ Confidence tiers (basis 3/4-5/≥6) — Task 2
- ✅ `lastObserved` field — Task 2
- ✅ Independent per-metric series — Task 2
- ✅ `activeYears` count — Task 2
- ✅ `PredictionsPanel` server component — Task 3
- ✅ Three always-rendered cards (Value → Context → Confidence hierarchy) — Task 3
- ✅ Direction arrows (compare 1-decimal floats, not integers) — Task 3
- ✅ Null state with metric name + activeYears — Task 3
- ✅ No numeric placeholders for null — Task 3
- ✅ Per-card confidence badges (green/blue/amber) — Task 3
- ✅ Admin intelligence page embed below InsightsPanel — Task 4
- ✅ `ForecastConfidence` used in `CONFIDENCE_BADGE` — matches Task 1 type
- ✅ `PredictionBundle.activeYears` used in null state — matches Task 1 field name
- ✅ Institution-only scope (no faculty/class/exam wiring) — confirmed by file map
