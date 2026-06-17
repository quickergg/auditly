# Phase 3.5 — Predictive Analytics Layer Design

**Date:** 2026-06-18
**Status:** Approved

---

## Overview

Phase 3.5 introduces a deterministic forecasting layer that reads institution-level time-series data and projects forward one term. It does not replace or reinterpret the existing analytics (3.3) or insight rules (3.4) — it adds a third kind of output:

| Layer | Output |
|---|---|
| 3.3 Analytics | facts (what is happening now) |
| 3.4 Insights | rule-based alerts (what is wrong now) |
| 3.5 Predictions | extrapolated trajectories (where things are heading) |

These layers never mix semantics. `InsightsPanel` renders diagnosis; `PredictionsPanel` renders trajectory. They are adjacent in the UI, never merged.

**Core design principle:** *No statistical fiction. Only observable behavior.*

A prediction is only produced when sufficient time-series data exists. "Insufficient data" is a valid, first-class output — not an error state.

---

## Section 1 — Data Layer

### Namespace

`src/lib/predictions/` — mirrors `src/lib/insights/`. Keeps the layer boundary physical, not just logical.

### Types (`src/lib/predictions/types.ts`)

```ts
export type ForecastConfidence = "low" | "moderate" | "high";

export type ForecastPoint = {
  value:        number;            // projected next-term value, clamped to [0, 100], rounded to 1 decimal
  lastObserved: number;            // last active data point value — the comparison anchor
  confidence:   ForecastConfidence;
  basis:        number;            // number of active data points used for extrapolation
};

export type PredictionBundle = {
  activeYears:              number;            // count of data points with activeExamCount > 0
  passRateForecast:         ForecastPoint | null;
  avgScoreForecast:         ForecastPoint | null;
  publicationRateForecast:  ForecastPoint | null;
};
```

**`ForecastPoint | null`:** `null` means the metric's active series has fewer than 3 data points — no forecast is produced. `activeYears` provides the count the UI needs to render the "N of 3 required" message.

**`activeYears` definition:** Count of `dataPoints` where `activeExamCount > 0` — i.e., years contributing to at least one forecastable metric series. This is the upper bound across all metrics; individual metrics may have a lower `basis` count if some active years have null values for that metric (e.g., years where all attempts had null percent). `activeYears` and per-metric `basis` are independent and both visible in the UI.

**Scope:** Predictions are institution scope only. `PredictionBundle` is always institution-level because `InstitutionTrendsResult` — its only input — is institution-level. There is no faculty, class, or exam variant.

### Confidence tiers

Confidence is derived from `basis` (series length) only. It does not account for volatility or residual variance.

| basis | confidence |
|---|---|
| < 3 | `null` (no forecast) |
| 3 | `"low"` |
| 4–5 | `"moderate"` |
| ≥ 6 | `"high"` |

**Spec note:** *Confidence reflects data depth (sample size) only, not volatility. Two series with the same basis count receive the same confidence tier regardless of variance. This is an intentional simplification for Phase 3.5 — variance-adjusted confidence is deferred to a future phase.*

**Hard constraint:** Confidence MUST NOT be interpreted as statistical accuracy or prediction error margin. It is a data depth indicator only. It must not be used for automated thresholds, risk scoring, or decisions downstream of the UI.

### Explicitly excluded from Phase 3.5

- ❌ Topic decay forecast — `TopicMasteryResult` is cross-sectional (no time axis); any extrapolation would be structurally ungrounded
- ❌ Risk ratio forecast — `StudentRiskReport` is a snapshot; no per-term risk history is stored
- ❌ AI-assisted or probabilistic inference
- ❌ Multi-step projection (compounding error, false precision)
- ❌ Faculty, class, or exam scope predictions

---

## Section 2 — Forecast Engine

### `buildPredictions` (`src/lib/predictions/buildPredictions.ts`)

Pure function. No Prisma. No side effects. Same pattern as `buildStudentRisk`, `buildTopicMastery`, etc.

```ts
import { computeSlope } from "@/lib/analytics/computeSlope";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";
import type { ForecastPoint, ForecastConfidence, PredictionBundle } from "./types";

export function buildPredictions(trends: InstitutionTrendsResult): PredictionBundle {
  const active = trends.dataPoints.filter((p) => p.activeExamCount > 0);
  const activeYears = active.length;

  const passRates  = active.map((p) => p.passRate).filter((v): v is number => v !== null);
  const avgScores  = active.map((p) => p.avgScore).filter((v): v is number => v !== null);
  const pubRates   = active.map((p) => p.publicationRate).filter((v): v is number => v !== null);

  return {
    activeYears,
    passRateForecast:        forecastSeries(passRates),
    avgScoreForecast:        forecastSeries(avgScores),
    publicationRateForecast: forecastSeries(pubRates),
  };
}
```

### `forecastSeries` — internal helper

```ts
function forecastSeries(values: number[]): ForecastPoint | null {
  if (values.length < 3) return null;

  const slope        = computeSlope(values);
  const lastObserved = values[values.length - 1];
  const raw          = lastObserved + slope;
  const clamped      = Math.max(0, Math.min(100, raw));

  return {
    value:        Math.round(clamped * 10) / 10,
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

### Algorithm notes

**Slope indexing:** `computeSlope` is called over implicit index values `[0..n-1]`, representing chronological ordering of active academic years. Callers must not pass non-uniformly spaced values — the builder filters to active years and passes them in `startsOn`-ascending order (which `buildInstitutionTrends` already guarantees). **Hard rule: ordering must always derive from `startsOn`, never from insertion order, Prisma default ordering, or array index. Using a different ordering produces a numerically plausible but semantically wrong slope.**

**One step ahead only:** The projection is `lastObserved + slope` — exactly one term forward. Multi-step projection compounds error without communicating that to users.

**Clamping:** Projected values outside `[0, 100]` are clamped, not rejected. *Clamping reflects bounded metric space, not model correction. A forecast of `100` means the extrapolation reached or exceeded the ceiling — not that a perfect rate is predicted.*

**Independent series:** Each metric is extracted and filtered separately. A year where `avgScore` is null (all attempts had null percent) still contributes to the `passRate` series. Basis counts can differ across the three forecasts in the same bundle, which is correct.

### Test cases

| Scenario | Expected |
|---|---|
| 0 active years | all three forecasts `null`, `activeYears: 0` |
| 1 active year | all three `null`, `activeYears: 1` |
| 2 active years | all three `null`, `activeYears: 2` |
| 3 active years, all pass rates present | `passRateForecast.confidence === "low"` |
| 4–5 active years | `confidence === "moderate"` |
| ≥ 6 active years | `confidence === "high"` |
| Flat series [70, 70, 70] | `value ≈ 70` |
| Rising series [60, 70, 80] | `value > 80` |
| Declining series [80, 70, 60] | `value < 60` |
| Rising trend, last value = 98 | `value === 100` (clamped) |
| Declining trend, last value = 2 | `value === 0` (clamped) |
| Some years have null avgScore | `avgScoreForecast.basis < passRateForecast.basis` |
| `lastObserved` field | equals `values[values.length - 1]`, rounded to 1 decimal |

---

## Section 3 — UI Layer

### `PredictionsPanel` (`src/components/PredictionsPanel.tsx`)

Server component (no `"use client"` directive). Mirrors `InsightsPanel` in structure.

```ts
type Props = {
  predictions: PredictionBundle;
};
```

### Embed point

Admin intelligence page only (`/admin/intelligence/page.tsx`). No faculty, class, or exam embeds — institution scope required for time-series forecasting.

### Admin intelligence page layout

```
InsightsPanel        ← diagnosis (3.4)
PredictionsPanel     ← trajectory (3.5) — new
StudentRisk
TopicMastery
ExamQuality
```

### Card structure — three cards, always rendered

Card semantic hierarchy: **Value → Context → Confidence**

```
Projected Pass Rate
────────────────────────────
68.4%                [high]
↑ from 65.2% last observed
Based on 6 years of data
```

**Change direction** — derived from raw (pre-rounding) `value` vs raw `lastObserved`. Comparison uses the unrounded computed values; only the display strings are rounded to 1 decimal:
- raw `value > lastObserved` → "↑ from X% last observed"
- raw `value < lastObserved` → "↓ from X% last observed"
- raw `value === lastObserved` (exactly equal, e.g. slope is 0) → "→ stable at X% last observed"

Comparing rounded values is prohibited — it produces false "stable" arrows when a real directional change exists (e.g., `69.94 → 69.9` and `70.04 → 70.0` look equal when rounded but the raw values differ).

**Confidence badge colors:**
| Confidence | Color |
|---|---|
| `"high"` | green |
| `"moderate"` | blue |
| `"low"` | amber |

### Null state — when forecast is `null`

The card is always rendered. Absence of a forecast is itself meaningful information.

```
Projected Pass Rate
────────────────────────────
Insufficient data
Pass rate requires 3 years — 1 available
```

**Strict null rule:** When `ForecastPoint` is `null`, the card renders text only. No `0%`, no `--`, no `NaN`, no numeric placeholder. This is a hard constraint — numeric fallbacks silently corrupt interpretation.

The null message format is `"[Metric name] requires 3 years — N available"` where N is `predictions.activeYears`. Each card includes its metric name in the message so users understand which metric is insufficient when multiple cards exist.

### Per-metric independence in UI

Each card independently shows its own `basis` count. The UI does not imply a shared dataset — three cards with three different "Based on N years" messages is correct and expected.

---

## File Map

| Path | Action | Purpose |
|---|---|---|
| `src/lib/predictions/types.ts` | Create | `ForecastPoint`, `ForecastConfidence`, `PredictionBundle` |
| `src/lib/predictions/buildPredictions.ts` | Create | Pure forecast builder |
| `src/lib/predictions/__tests__/buildPredictions.test.ts` | Create | Full test coverage |
| `src/components/PredictionsPanel.tsx` | Create | Server component UI |
| `src/app/(admin)/admin/intelligence/page.tsx` | Modify | Add `buildPredictions` call, render `PredictionsPanel` |

---

## Security Constraints

- `PredictionBundle` contains no PII, no student identifiers, no answer keys
- `buildPredictions` reads only `InstitutionTrendsResult` — already a safe aggregate
- No new Prisma queries — `getInstitutionTrends()` is already called by the intelligence page
- Admin page is already role-protected — no changes needed

---

## What Phase 3.5 Does Not Do

- Does not replace or modify 3.3 analytics builders
- Does not add or remove insight rules (3.4)
- Does not introduce probabilistic, stochastic, or AI-assisted inference
- Does not produce predictions at faculty, class, or exam scope
- Does not store predictions in the database — they are computed on each page load from live trend data
