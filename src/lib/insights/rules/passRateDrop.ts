import { PASS_RATE_DROP_WARNING, PASS_RATE_DROP_CRITICAL } from "../constants";
import type { Insight, InsightContext, InsightRule } from "../types";

export const passRateDropRule: InsightRule = {
  id:              "pass_rate_drop",
  priority:        100,
  supportedScopes: ["institution"],

  evaluate(ctx: InsightContext): Insight | null {
    if (!ctx.bundle.trends) return null;

    const active = ctx.bundle.trends.dataPoints.filter((p) => p.activeExamCount > 0);
    if (active.length < 2) return null;

    const current  = active[active.length - 1];
    const previous = active[active.length - 2];

    if (current.passRate === null || previous.passRate === null) return null;

    const drop = previous.passRate - current.passRate;
    if (drop < PASS_RATE_DROP_WARNING) return null;

    return {
      id:       "pass_rate_drop",
      kind:     "pass_rate_drop",
      severity: drop >= PASS_RATE_DROP_CRITICAL ? "critical" : "warning",
      data: {
        drop,
        currentRate:   current.passRate,
        previousRate:  previous.passRate,
        currentYear:   current.yearLabel,
        previousYear:  previous.yearLabel,
      },
    };
  },
};
