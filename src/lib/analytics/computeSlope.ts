// src/lib/analytics/computeSlope.ts

export const TREND_SLOPE_THRESHOLD = 2;

export function computeSlope(percents: number[]): number {
  const n = percents.length;
  const xMean = (n - 1) / 2;
  const yMean = percents.reduce((s, p) => s + p, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i++) {
    numerator   += (i - xMean) * (percents[i] - yMean);
    denominator += (i - xMean) ** 2;
  }
  return denominator > 0 ? numerator / denominator : 0;
}
