import type { StudentRaw, StudentAnalytics } from "@/lib/admin/reports/types";

// Percent-per-exam slope must exceed this magnitude to register as a trend
const TREND_SLOPE_THRESHOLD = 2;

export function computeStudentAnalytics(raw: StudentRaw): StudentAnalytics {
  const totalAttempts = raw.attempts.length;
  const passCount     = raw.attempts.filter((a) => a.passed === true).length;
  const failCount     = raw.attempts.filter((a) => a.passed === false).length;

  const nonNullPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const avgPercent =
    nonNullPercents.length > 0
      ? nonNullPercents.reduce((s, p) => s + p, 0) / nonNullPercents.length
      : null;

  let trend: StudentAnalytics["trend"] = "insufficient_data";

  if (nonNullPercents.length >= 3) {
    const n     = nonNullPercents.length;
    const xMean = (n - 1) / 2;
    const yMean = nonNullPercents.reduce((s, p) => s + p, 0) / n;

    let numerator   = 0;
    let denominator = 0;
    for (let i = 0; i < n; i++) {
      numerator   += (i - xMean) * (nonNullPercents[i] - yMean);
      denominator += (i - xMean) ** 2;
    }

    const slope = denominator > 0 ? numerator / denominator : 0;

    if (slope > TREND_SLOPE_THRESHOLD)       trend = "improving";
    else if (slope < -TREND_SLOPE_THRESHOLD) trend = "declining";
    else                                     trend = "stable";
  }

  return { stats: { totalAttempts, passCount, failCount, avgPercent }, trend };
}
