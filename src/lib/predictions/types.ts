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
