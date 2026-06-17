import { describe, it, expect } from "vitest";
import { riskClusterRule } from "../riskCluster";
import type { InsightContext } from "../../types";
import type { StudentRiskReport, StudentRiskEntry } from "@/lib/analytics/types";

function makeEntry(id: string): StudentRiskEntry {
  return {
    studentId: id,
    studentName: `Student ${id}`,
    studentNumber: id,
    riskLevel: "at_risk",
    reasons: [],
    stats: {
      totalAttempts: 1,
      failCount: 1,
      avgPercent: 40,
      avgPassingThreshold: 60,
      trend: "stable",
    },
  };
}

function makeReport(
  highRisk: number,
  atRisk: number,
  declining = 0,
  noActivity = 0
): StudentRiskReport {
  const make = (n: number, i = 0) =>
    Array.from({ length: n }, (_, j) => makeEntry(`s${i + j}`));
  return {
    highRisk: make(highRisk),
    atRisk: make(atRisk, highRisk),
    declining: make(declining, highRisk + atRisk),
    noActivity: make(noActivity, highRisk + atRisk + declining),
  };
}

function makeCtx(
  risk: StudentRiskReport,
  scopeType: "institution" | "faculty" | "class" | "exam" = "institution"
): InsightContext {
  const scope =
    scopeType === "institution"
      ? { type: "institution" as const }
      : scopeType === "faculty"
        ? { type: "faculty" as const, facultyId: "f1" }
        : scopeType === "class"
          ? { type: "class" as const, classId: "c1" }
          : { type: "exam" as const, examId: "e1" };
  return {
    scope,
    bundle: {
      risk,
      mastery: {
        topicMastery: null,
        difficultyMastery: null,
        cognitiveMastery: null,
        coverage: { taggedAnswers: 0, totalAnswers: 0 },
      },
      quality: [],
    },
  };
}

describe("riskClusterRule", () => {
  it("returns null when combined highRisk + atRisk < 5", () => {
    expect(riskClusterRule.evaluate(makeCtx(makeReport(2, 2)))).toBeNull();
  });

  it("fires when combined count === 5 (at threshold)", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeReport(3, 2)));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("warning");
    expect(result!.kind).toBe("risk_cluster");
    expect(result!.data.count).toBe(5);
  });

  it("returns correct total including declining and noActivity", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeReport(3, 2, 2, 1)));
    expect(result!.data.count).toBe(5);
    expect(result!.data.total).toBe(8);
  });

  it("does not include classId or examId at institution scope", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeReport(3, 2)));
    expect(result!.data.classId).toBeUndefined();
    expect(result!.data.examId).toBeUndefined();
  });

  it("includes classId at class scope", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeReport(3, 2), "class"));
    expect(result!.data.classId).toBe("c1");
    expect(result!.data.examId).toBeUndefined();
  });

  it("includes classId and examId at exam scope", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeReport(3, 2), "exam"));
    expect(result!.data.examId).toBe("e1");
  });

  it("severity is always warning, never critical", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeReport(50, 50)));
    expect(result!.severity).toBe("warning");
  });

  it("has correct metadata", () => {
    expect(riskClusterRule.id).toBe("risk_cluster");
    expect(riskClusterRule.priority).toBe(90);
    expect(riskClusterRule.supportedScopes).toEqual([
      "institution",
      "faculty",
      "class",
      "exam",
    ]);
  });
});
