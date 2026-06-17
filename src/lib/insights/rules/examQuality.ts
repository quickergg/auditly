import type { Insight, InsightContext, InsightRule } from "../types";

export const examQualityRule: InsightRule = {
  id:              "exam_quality",
  priority:        70,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const { quality } = ctx.bundle;
    if (quality.length === 0) return null;

    const flagged = quality.filter((q) => q.flaggedCount > 0);
    if (flagged.length === 0) return null;

    const ratio = flagged.length / quality.length;

    return {
      id:       "exam_quality",
      kind:     "exam_quality",
      severity: ratio > 0.5 ? "critical" : "warning",
      data: {
        affectedExamCount: flagged.length,
        totalExamCount:    quality.length,
        examIds:           flagged.map((q) => q.examId),
      },
    };
  },
};
