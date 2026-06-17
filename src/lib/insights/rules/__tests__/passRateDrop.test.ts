import { describe, it, expect } from "vitest";
import { passRateDropRule } from "../passRateDrop";
import type { InsightContext } from "../../types";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";

function makeCtx(trends?: InstitutionTrendsResult): InsightContext {
  return {
    scope: { type: "institution" },
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality: [],
      trends,
    },
  };
}

function makeDataPoint(yearLabel: string, passRate: number | null, activeExamCount = 1) {
  return {
    yearLabel,
    startsOn: new Date(`${yearLabel}-01-01`),
    examVolume: activeExamCount,
    activeExamCount,
    passRate,
    avgScore: null,
    publicationRate: null,
  };
}

describe("passRateDropRule", () => {
  it("returns null when bundle.trends is absent", () => {
    expect(passRateDropRule.evaluate(makeCtx(undefined))).toBeNull();
  });

  it("returns null when fewer than 2 active data points", () => {
    const trends: InstitutionTrendsResult = {
      dataPoints: [makeDataPoint("2025", 80)],
      yearsWithData: 1,
    };
    expect(passRateDropRule.evaluate(makeCtx(trends))).toBeNull();
  });

  it("returns null when either recent year has null passRate", () => {
    const trends: InstitutionTrendsResult = {
      dataPoints: [makeDataPoint("2024", null), makeDataPoint("2025", null)],
      yearsWithData: 0,
    };
    expect(passRateDropRule.evaluate(makeCtx(trends))).toBeNull();
  });

  it("returns null when drop < PASS_RATE_DROP_WARNING (10)", () => {
    const trends: InstitutionTrendsResult = {
      dataPoints: [makeDataPoint("2024", 80), makeDataPoint("2025", 73)],
      yearsWithData: 2,
    };
    expect(passRateDropRule.evaluate(makeCtx(trends))).toBeNull();
  });

  it("returns warning insight when drop >= 10 and < 20", () => {
    const trends: InstitutionTrendsResult = {
      dataPoints: [makeDataPoint("2024", 80), makeDataPoint("2025", 65)],
      yearsWithData: 2,
    };
    const result = passRateDropRule.evaluate(makeCtx(trends));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("warning");
    expect(result!.kind).toBe("pass_rate_drop");
    expect(result!.data).toEqual({
      drop: 15,
      currentRate: 65,
      previousRate: 80,
      currentYear: "2025",
      previousYear: "2024",
    });
  });

  it("returns critical insight when drop >= 20", () => {
    const trends: InstitutionTrendsResult = {
      dataPoints: [makeDataPoint("2024", 80), makeDataPoint("2025", 55)],
      yearsWithData: 2,
    };
    const result = passRateDropRule.evaluate(makeCtx(trends));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("critical");
    expect(result!.data.drop).toBe(25);
  });

  it("skips data points where activeExamCount === 0", () => {
    const trends: InstitutionTrendsResult = {
      dataPoints: [
        makeDataPoint("2023", 80, 1),
        makeDataPoint("2024", 50, 0),   // no active exams — skip
        makeDataPoint("2025", 65, 1),
      ],
      yearsWithData: 2,
    };
    const result = passRateDropRule.evaluate(makeCtx(trends));
    // drop = 80 - 65 = 15 => warning
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("warning");
    expect(result!.data.previousYear).toBe("2023");
    expect(result!.data.currentYear).toBe("2025");
  });

  it("has correct metadata", () => {
    expect(passRateDropRule.id).toBe("pass_rate_drop");
    expect(passRateDropRule.priority).toBe(100);
    expect(passRateDropRule.supportedScopes).toEqual(["institution"]);
  });
});
