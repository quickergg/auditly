import { LOW_TOPIC_ACCURACY_WARNING, LOW_TOPIC_ACCURACY_CRITICAL } from "../constants";
import type { Insight, InsightContext, InsightRule, InsightSeverity } from "../types";

export const topicWeaknessRule: InsightRule = {
  id:              "topic_weakness",
  priority:        60,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const topics = ctx.bundle.mastery.topicMastery;
    if (!topics) return null;

    const eligible = topics.filter((t) => !t.smallSample);
    const weak = eligible.filter((t) => t.accuracy < LOW_TOPIC_ACCURACY_WARNING);
    if (weak.length === 0) return null;

    const severity: InsightSeverity = weak.some((t) => t.accuracy < LOW_TOPIC_ACCURACY_CRITICAL)
      ? "critical"
      : "warning";

    return {
      id:       "topic_weakness",
      kind:     "topic_weakness",
      severity,
      data: {
        weakTopics: weak.map((t) => ({
          topic:       t.label,
          accuracy:    t.accuracy,
          answerCount: t.answerCount,
        })),
      },
    };
  },
};
