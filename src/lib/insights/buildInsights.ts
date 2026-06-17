import type { Insight, InsightContext, InsightRule } from "./types";

export function buildInsights(
  ctx:   InsightContext,
  rules: InsightRule[],
): Insight[] {
  const scopeType = ctx.scope.type;
  return rules
    .filter((r) => r.supportedScopes.includes(scopeType))
    .sort((a, b) => b.priority - a.priority)
    .map((r) => r.evaluate(ctx))
    .filter((i): i is Insight => i !== null);
}
