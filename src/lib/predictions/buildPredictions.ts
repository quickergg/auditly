// src/lib/predictions/buildPredictions.ts
import { computeSlope } from "@/lib/analytics/computeSlope";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";
import type { ForecastConfidence, ForecastPoint, PredictionBundle } from "./types";

export function buildPredictions(trends: InstitutionTrendsResult): PredictionBundle {
  // dataPoints are startsOn-ascending (guaranteed by buildInstitutionTrends)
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
