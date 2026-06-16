import { buildInsightBadge } from "@/lib/assessment-list";
import type { ExamRaw, ExamAnalytics, InsightBadge } from "@/lib/admin/reports/types";

export function computeExamAnalytics(raw: ExamRaw): ExamAnalytics {
  const attemptCount = raw.attempts.length;
  const passCount    = raw.attempts.filter((a) => a.passed === true).length;
  const failCount    = raw.attempts.filter((a) => a.passed === false).length;

  const nonNullPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const avgPercent =
    nonNullPercents.length > 0
      ? nonNullPercents.reduce((sum, p) => sum + p, 0) / nonNullPercents.length
      : null;

  const passRate = attemptCount > 0 ? (passCount / attemptCount) * 100 : null;

  const perAttempt = raw.attempts.map((a) => ({
    studentNumber: a.student.studentNumber,
    insightBadge:
      a.percent !== null
        ? (buildInsightBadge(a.percent, raw.exam.passingPercent) as InsightBadge)
        : null,
  }));

  const perQuestion = raw.questions.map((q) => ({
    number: q.number,
    difficultyIndex: q.totalAnswers > 0 ? q.correctCount / q.totalAnswers : 0,
  }));

  return {
    stats: { attemptCount, passCount, failCount, avgPercent, passRate },
    perAttempt,
    perQuestion,
  };
}
