import { RISK_CLUSTER_SIZE } from "../constants";
import type { Insight, InsightContext, InsightRule } from "../types";

export const riskClusterRule: InsightRule = {
  id: "risk_cluster",
  priority: 90,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const { risk } = ctx.bundle;
    const count = risk.highRisk.length + risk.atRisk.length;
    if (count < RISK_CLUSTER_SIZE) return null;

    const total =
      count + risk.declining.length + risk.noActivity.length;

    const data: Record<string, unknown> = { count, total };
    if (ctx.scope.type === "class") data.classId = ctx.scope.classId;
    if (ctx.scope.type === "exam") data.examId = ctx.scope.examId;

    return {
      id: "risk_cluster",
      kind: "risk_cluster",
      severity: "warning",
      data,
    };
  },
};
