// src/lib/analytics/buildStudentRisk.ts
import { computeSlope, TREND_SLOPE_THRESHOLD } from "./computeSlope";
import type {
  StudentRaw, StudentAnswerRaw,
  StudentRiskEntry, StudentRiskReport,
} from "./types";

export function buildStudentRisk(students: StudentRaw[]): StudentRiskReport {
  const report: StudentRiskReport = { highRisk: [], atRisk: [], declining: [], noActivity: [] };

  for (const s of students) {
    const attempts = s.attempts;
    const failCount = attempts.filter((a) => a.passed === false).length;
    const totalAttempts = attempts.length;

    const percents = attempts
      .map((a) => a.percent)
      .filter((p): p is number => p !== null);

    const avgPercent =
      percents.length > 0
        ? percents.reduce((sum, p) => sum + p, 0) / percents.length
        : null;

    const avgPassingThreshold =
      attempts.length > 0
        ? attempts.reduce((sum, a) => sum + a.passingPercent, 0) / attempts.length
        : 75;

    let trend: StudentRiskEntry["stats"]["trend"] = "insufficient_data";
    if (percents.length >= 3) {
      const slope = computeSlope(percents);
      if (slope > TREND_SLOPE_THRESHOLD)       trend = "improving";
      else if (slope < -TREND_SLOPE_THRESHOLD) trend = "declining";
      else                                     trend = "stable";
    }

    const stats: StudentRiskEntry["stats"] = {
      totalAttempts, failCount, avgPercent, avgPassingThreshold, trend,
    };

    let riskLevel: StudentRiskEntry["riskLevel"] | null = null;
    if (failCount >= 2) {
      riskLevel = "high_risk";
    } else if (failCount === 1) {
      riskLevel = "at_risk";
    } else if (trend === "declining") {
      riskLevel = "declining";
    } else if (avgPercent !== null && avgPercent < avgPassingThreshold) {
      riskLevel = "at_risk";
    } else if (totalAttempts === 0) {
      riskLevel = "no_activity";
    }

    if (!riskLevel) continue;

    const reasons = buildReasons(s, stats, trend, percents.length);

    const entry: StudentRiskEntry = {
      studentId: s.id,
      studentName: s.name,
      studentNumber: s.studentNumber,
      riskLevel,
      reasons,
      stats,
    };

    const key = riskLevelKey(riskLevel);
    report[key].push(entry);
  }

  return report;
}

function riskLevelKey(level: StudentRiskEntry["riskLevel"]): keyof StudentRiskReport {
  if (level === "high_risk")  return "highRisk";
  if (level === "at_risk")    return "atRisk";
  if (level === "declining")  return "declining";
  return "noActivity";
}

function buildReasons(
  s: StudentRaw,
  stats: StudentRiskEntry["stats"],
  trend: StudentRiskEntry["stats"]["trend"],
  nonNullPercentCount: number,
): string[] {
  const reasons: string[] = [];

  if (stats.failCount >= 2)       reasons.push(`Failed ${stats.failCount} exams`);
  else if (stats.failCount === 1) reasons.push(`Failed 1 exam`);

  if (stats.avgPercent !== null && stats.avgPercent < stats.avgPassingThreshold) {
    reasons.push(`Average score ${Math.round(stats.avgPercent)}%`);
  }

  if (trend === "declining") {
    reasons.push(`Declining trend across last ${nonNullPercentCount} exams`);
  }

  const cogMap = buildAccuracyMap(s.answers, (a) => a.cognitiveLevel);
  if (cogMap.size > 0) {
    const worst = rankByAccuracy(cogMap)
      .filter(({ pct }) => pct < 60)
      .slice(0, 1);
    for (const { label, pct } of worst) {
      reasons.push(`Weak in ${label} questions (${pct}% accuracy)`);
    }
  }

  const topicMap = buildAccuracyMap(s.answers, (a) => a.topic);
  if (topicMap.size > 0) {
    const worst = rankByAccuracy(topicMap)
      .filter(({ pct }) => pct < 50)
      .slice(0, 2);
    for (const { label, pct } of worst) {
      reasons.push(`Weak in ${label} (${pct}% accuracy)`);
    }
  }

  return reasons.slice(0, 4);
}

function buildAccuracyMap(
  answers: StudentAnswerRaw[],
  getKey: (a: StudentAnswerRaw) => string | null,
): Map<string, { correct: number; total: number }> {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const key = getKey(a);
    if (!key) continue;
    const cur = map.get(key) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(key, cur);
  }
  return map;
}

function rankByAccuracy(map: Map<string, { correct: number; total: number }>) {
  return [...map.entries()]
    .map(([label, { correct, total }]) => ({
      label,
      pct: Math.round(100 * correct / total),
    }))
    .sort((a, b) => a.pct - b.pct);
}
