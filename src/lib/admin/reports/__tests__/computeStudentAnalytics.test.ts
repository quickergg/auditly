import { describe, it, expect } from "vitest";
import { computeStudentAnalytics } from "@/lib/admin/reports/analytics/computeStudentAnalytics";
import type { StudentRaw } from "@/lib/admin/reports/types";

const baseStudent: StudentRaw["student"] = {
  studentNumber: "2021-0001",
  firstName: "Alice",
  lastName: "Reyes",
  yearLevel: 4,
  email: "alice@school.edu",
};

const makeAttempt = (percent: number | null, passed: boolean | null) => ({
  percent,
  passed,
  enteredAt: new Date(),
  exam: { title: "Midterm", class: "BSA-4A", passingPercent: 75 },
});

describe("computeStudentAnalytics()", () => {
  it("computes correct stats", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [
        makeAttempt(80, true),
        makeAttempt(60, false),
        makeAttempt(90, true),
      ],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.stats.totalAttempts).toBe(3);
    expect(result.stats.passCount).toBe(2);
    expect(result.stats.failCount).toBe(1);
    expect(result.stats.avgPercent).toBeCloseTo(76.67, 1);
  });

  it("returns null avgPercent when all percents are null", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(null, null)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.stats.avgPercent).toBeNull();
  });

  it("returns insufficient_data when fewer than 3 attempts", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(80, true), makeAttempt(85, true)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("insufficient_data");
  });

  it("detects improving trend (rising percents)", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(60, false), makeAttempt(70, false), makeAttempt(85, true), makeAttempt(90, true)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("improving");
  });

  it("detects declining trend (falling percents)", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(90, true), makeAttempt(75, true), makeAttempt(60, false), makeAttempt(50, false)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("declining");
  });

  it("detects stable trend (flat percents)", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(76, true), makeAttempt(77, true), makeAttempt(76, true)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("stable");
  });
});
