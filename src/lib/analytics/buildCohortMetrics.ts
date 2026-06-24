// src/lib/analytics/buildCohortMetrics.ts
import type { TrendAttemptRaw, CohortMetrics, ScoreBucket } from "./types";

const BUCKET_DEFS: Array<{ range: string; minPct: number; maxPct: number }> = [
  { range: "0–59",   minPct: 0,  maxPct: 59  },
  { range: "60–69",  minPct: 60, maxPct: 69  },
  { range: "70–79",  minPct: 70, maxPct: 79  },
  { range: "80–89",  minPct: 80, maxPct: 89  },
  { range: "90–100", minPct: 90, maxPct: 100 },
];

export function buildCohortMetrics(
  attempts: TrendAttemptRaw[],
  totalExams: number,
): CohortMetrics {
  const totalSubmissions = attempts.length;

  const percents = attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const avgScore =
    percents.length > 0
      ? percents.reduce((s, p) => s + p, 0) / percents.length
      : null;

  const passCount = attempts.filter((a) => a.passed === true).length;
  const passRate  =
    totalSubmissions > 0 ? (passCount / totalSubmissions) * 100 : null;

  const scoreSpread =
    percents.length >= 2
      ? Math.max(...percents) - Math.min(...percents)
      : null;

  const scoreBuckets: ScoreBucket[] = BUCKET_DEFS.map(({ range, minPct, maxPct }) => ({
    range,
    minPct,
    maxPct,
    count: percents.filter((p) => p >= minPct && p <= maxPct).length,
  }));

  return { totalSubmissions, totalExams, avgScore, passRate, scoreSpread, scoreBuckets };
}
