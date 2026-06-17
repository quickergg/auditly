import { describe, it, expect, vi } from "vitest";
import { buildInsights } from "../buildInsights";
import type { InsightRule, InsightContext, Insight } from "../types";

function makeCtx(scopeType: "institution" | "faculty" | "class" | "exam"): InsightContext {
  const scope =
    scopeType === "institution" ? { type: "institution" as const }
    : scopeType === "faculty"   ? { type: "faculty" as const, facultyId: "f1" }
    : scopeType === "class"     ? { type: "class"   as const, classId:   "c1" }
    :                             { type: "exam"     as const, examId:    "e1" };
  return {
    scope,
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality: [],
    },
  };
}

function makeRule(id: string, priority: number, scopes: string[], result: Insight | null): InsightRule {
  return {
    id,
    priority,
    supportedScopes: scopes as InsightRule["supportedScopes"],
    evaluate: vi.fn().mockReturnValue(result),
  };
}

const MOCK_INSIGHT: Insight = { id: "r1", kind: "risk_cluster", severity: "warning", data: {} };

describe("buildInsights", () => {
  it("returns empty array when no rules match scope", () => {
    const rule = makeRule("r1", 100, ["institution"], MOCK_INSIGHT);
    const result = buildInsights(makeCtx("faculty"), [rule]);
    expect(result).toEqual([]);
    expect(rule.evaluate).not.toHaveBeenCalled();
  });

  it("calls evaluate only for rules whose supportedScopes include scope.type", () => {
    const r1 = makeRule("r1", 100, ["institution"], MOCK_INSIGHT);
    const r2 = makeRule("r2", 90, ["faculty"], null);
    const result = buildInsights(makeCtx("institution"), [r1, r2]);
    expect(r1.evaluate).toHaveBeenCalledOnce();
    expect(r2.evaluate).not.toHaveBeenCalled();
    expect(result).toEqual([MOCK_INSIGHT]);
  });

  it("filters out null results from evaluate", () => {
    const r1 = makeRule("r1", 100, ["institution"], null);
    const r2 = makeRule("r2", 90,  ["institution"], MOCK_INSIGHT);
    const result = buildInsights(makeCtx("institution"), [r1, r2]);
    expect(result).toEqual([MOCK_INSIGHT]);
  });

  it("sorts by priority descending before evaluating", () => {
    const order: string[] = [];
    const r1: InsightRule = { id: "low",  priority: 10,  supportedScopes: ["institution"], evaluate: () => { order.push("low");  return null; } };
    const r2: InsightRule = { id: "high", priority: 100, supportedScopes: ["institution"], evaluate: () => { order.push("high"); return null; } };
    buildInsights(makeCtx("institution"), [r1, r2]);
    expect(order).toEqual(["high", "low"]);
  });

  it("returns multiple insights in priority order", () => {
    const i1: Insight = { id: "r1", kind: "pass_rate_drop",    severity: "critical", data: {} };
    const i2: Insight = { id: "r2", kind: "publication_delay", severity: "warning",  data: {} };
    const r1 = makeRule("r1", 100, ["institution"], i1);
    const r2 = makeRule("r2", 80,  ["institution"], i2);
    const result = buildInsights(makeCtx("institution"), [r1, r2]);
    expect(result).toEqual([i1, i2]);
  });
});
