import { describe, it, expect } from "vitest";
import { buildCohortMetrics } from "../buildCohortMetrics";
import type { TrendAttemptRaw } from "../types";

describe("buildCohortMetrics", () => {
  it("returns null metrics and zero counts when there are no submissions", () => {
    const result = buildCohortMetrics([], 3);
    expect(result.totalSubmissions).toBe(0);
    expect(result.totalExams).toBe(3);
    expect(result.avgScore).toBeNull();
    expect(result.passRate).toBeNull();
    expect(result.scoreSpread).toBeNull();
    expect(result.scoreBuckets).toHaveLength(5);
    expect(result.scoreBuckets.every((b) => b.count === 0)).toBe(true);
  });

  it("computes avgScore and passRate correctly", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 60, passed: false },
      { percent: 80, passed: true  },
      { percent: 90, passed: true  },
    ];
    const result = buildCohortMetrics(attempts, 5);
    expect(result.totalSubmissions).toBe(3);
    expect(result.totalExams).toBe(5);
    expect(result.avgScore).toBeCloseTo((60 + 80 + 90) / 3, 5);
    expect(result.passRate).toBeCloseTo((2 / 3) * 100, 5);
  });

  it("computes scoreSpread as max minus min", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 40, passed: false },
      { percent: 95, passed: true  },
    ];
    const result = buildCohortMetrics(attempts, 1);
    expect(result.scoreSpread).toBeCloseTo(55, 5);
  });

  it("returns null scoreSpread when fewer than 2 scored attempts", () => {
    const result = buildCohortMetrics([{ percent: 75, passed: true }], 1);
    expect(result.scoreSpread).toBeNull();
  });

  it("excludes null percents from avgScore and scoreSpread, counts them in submissions", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: null, passed: null },
      { percent: 80,   passed: true },
    ];
    const result = buildCohortMetrics(attempts, 2);
    expect(result.totalSubmissions).toBe(2);
    expect(result.avgScore).toBeCloseTo(80, 5);
    expect(result.scoreSpread).toBeNull();
  });

  it("distributes scores into the correct buckets", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 45,  passed: false },  // 0–59
      { percent: 59,  passed: false },  // 0–59
      { percent: 65,  passed: false },  // 60–69
      { percent: 75,  passed: true  },  // 70–79
      { percent: 85,  passed: true  },  // 80–89
      { percent: 95,  passed: true  },  // 90–100
      { percent: 100, passed: true  },  // 90–100
    ];
    const result = buildCohortMetrics(attempts, 2);
    const [b0, b60, b70, b80, b90] = result.scoreBuckets;
    expect(b0.count).toBe(2);
    expect(b60.count).toBe(1);
    expect(b70.count).toBe(1);
    expect(b80.count).toBe(1);
    expect(b90.count).toBe(2);
  });

  it("assigns boundary scores to the correct buckets", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 60,  passed: false },  // 60–69, not 0–59
      { percent: 70,  passed: true  },  // 70–79, not 60–69
      { percent: 90,  passed: true  },  // 90–100, not 80–89
    ];
    const result = buildCohortMetrics(attempts, 1);
    const [b0, b60, b70, b80, b90] = result.scoreBuckets;
    expect(b0.count).toBe(0);
    expect(b60.count).toBe(1);
    expect(b70.count).toBe(1);
    expect(b80.count).toBe(0);
    expect(b90.count).toBe(1);
  });

  it("computes pass rate of 0% when all attempts failed", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 40, passed: false },
      { percent: 50, passed: false },
    ];
    const result = buildCohortMetrics(attempts, 1);
    expect(result.passRate).toBe(0);
  });

  it("computes pass rate of 100% when all attempts passed", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 80, passed: true },
      { percent: 90, passed: true },
    ];
    const result = buildCohortMetrics(attempts, 1);
    expect(result.passRate).toBe(100);
  });

  it("counts null passed values as neither pass nor fail in pass rate", () => {
    const attempts: TrendAttemptRaw[] = [
      { percent: 80, passed: null  },
      { percent: 90, passed: true  },
    ];
    const result = buildCohortMetrics(attempts, 1);
    expect(result.passRate).toBeCloseTo(50, 5);
  });
});
