import type { StudentRaw, StudentAnalytics } from "@/lib/admin/reports/types";
import { computeSlope, TREND_SLOPE_THRESHOLD } from "@/lib/analytics/computeSlope";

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
    const slope = computeSlope(nonNullPercents);
    if (slope > TREND_SLOPE_THRESHOLD)       trend = "improving";
    else if (slope < -TREND_SLOPE_THRESHOLD) trend = "declining";
    else                                     trend = "stable";
  }

  return { stats: { totalAttempts, passCount, failCount, avgPercent }, trend };
}
