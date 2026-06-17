import type { Insight, InsightContext, InsightRule } from "./types";
import { passRateDropRule }     from "./rules/passRateDrop";
import { riskClusterRule }      from "./rules/riskCluster";
import { publicationDelayRule } from "./rules/publicationDelay";
import { examQualityRule }      from "./rules/examQuality";
import { topicWeaknessRule }    from "./rules/topicWeakness";

export const ALL_RULES: InsightRule[] = [
  passRateDropRule,
  riskClusterRule,
  publicationDelayRule,
  examQualityRule,
  topicWeaknessRule,
];

export function buildInsights(
  ctx:   InsightContext,
  rules: InsightRule[] = ALL_RULES,
): Insight[] {
  const scopeType = ctx.scope.type;
  return rules
    .filter((r) => r.supportedScopes.includes(scopeType))
    .sort((a, b) => b.priority - a.priority)
    .map((r) => r.evaluate(ctx))
    .filter((i): i is Insight => i !== null);
}
