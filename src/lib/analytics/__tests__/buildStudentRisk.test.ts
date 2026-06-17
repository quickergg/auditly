// src/lib/analytics/__tests__/buildStudentRisk.test.ts
import { describe, it, expect } from "vitest";
import { buildStudentRisk } from "../buildStudentRisk";
import type { StudentRaw, StudentAnswerRaw } from "../types";

function makeStudent(overrides: Partial<StudentRaw> & { id?: string }): StudentRaw {
  return {
    id:            overrides.id ?? "s1",
    name:          overrides.name ?? "Test Student",
    studentNumber: overrides.studentNumber ?? "2023-0001",
    attempts:      overrides.attempts ?? [],
    answers:       overrides.answers ?? [],
  };
}

function makeAttempt(percent: number | null, passed: boolean | null, passingPercent = 75) {
  return { percent, passed, passingPercent };
}

describe("buildStudentRisk", () => {
  it("classifies high_risk when failCount >= 2", () => {
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk).toHaveLength(1);
    expect(report.highRisk[0].studentId).toBe("s1");
    expect(report.highRisk[0].riskLevel).toBe("high_risk");
  });

  it("classifies at_risk when failCount === 1", () => {
    const s = makeStudent({ attempts: [makeAttempt(70, false)] });
    const report = buildStudentRisk([s]);
    expect(report.atRisk).toHaveLength(1);
    expect(report.atRisk[0].riskLevel).toBe("at_risk");
  });

  it("classifies at_risk when avg < passing threshold and no failures", () => {
    const s = makeStudent({
      attempts: [makeAttempt(60, true, 75)],
    });
    const report = buildStudentRisk([s]);
    expect(report.atRisk).toHaveLength(1);
  });

  it("classifies declining when trend is declining over 3+ attempts", () => {
    const s = makeStudent({
      attempts: [
        makeAttempt(90, true),
        makeAttempt(75, true),
        makeAttempt(55, true),
      ],
    });
    const report = buildStudentRisk([s]);
    expect(report.declining).toHaveLength(1);
    expect(report.declining[0].stats.trend).toBe("declining");
  });

  it("classifies no_activity when no attempts", () => {
    const s = makeStudent({ attempts: [] });
    const report = buildStudentRisk([s]);
    expect(report.noActivity).toHaveLength(1);
  });

  it("excludes healthy students from all arrays", () => {
    const s = makeStudent({
      attempts: [makeAttempt(85, true), makeAttempt(90, true), makeAttempt(88, true)],
    });
    const report = buildStudentRisk([s]);
    const total = report.highRisk.length + report.atRisk.length + report.declining.length + report.noActivity.length;
    expect(total).toBe(0);
  });

  it("high_risk wins over declining (priority)", () => {
    const s = makeStudent({
      attempts: [
        makeAttempt(90, false),
        makeAttempt(75, false),
        makeAttempt(55, false),
      ],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk).toHaveLength(1);
    expect(report.declining).toHaveLength(0);
  });

  it("includes reasons with fail count", () => {
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk[0].reasons).toContain("Failed 2 exams");
  });

  it("includes cognitive weakness reason when accuracy < 60%", () => {
    const answers: StudentAnswerRaw[] = [
      { isCorrect: false, cognitiveLevel: "Apply", topic: null },
      { isCorrect: false, cognitiveLevel: "Apply", topic: null },
      { isCorrect: false, cognitiveLevel: "Apply", topic: null },
    ];
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
      answers,
    });
    const report = buildStudentRisk([s]);
    const reasons = report.highRisk[0].reasons;
    expect(reasons.some((r) => r.includes("Apply"))).toBe(true);
  });

  it("includes topic weakness reason when accuracy < 50%", () => {
    const answers: StudentAnswerRaw[] = [
      { isCorrect: false, cognitiveLevel: null, topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: null, topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: null, topic: "Algebra" },
    ];
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
      answers,
    });
    const report = buildStudentRisk([s]);
    const reasons = report.highRisk[0].reasons;
    expect(reasons.some((r) => r.includes("Algebra"))).toBe(true);
  });

  it("caps reasons at 4", () => {
    const answers: StudentAnswerRaw[] = [
      { isCorrect: false, cognitiveLevel: "Apply", topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: "Apply", topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: "Apply", topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: null, topic: "Geometry" },
      { isCorrect: false, cognitiveLevel: null, topic: "Geometry" },
      { isCorrect: false, cognitiveLevel: null, topic: "Geometry" },
    ];
    const s = makeStudent({
      attempts: [
        makeAttempt(90, false),
        makeAttempt(75, false),
        makeAttempt(55, false),
      ],
      answers,
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk[0].reasons.length).toBeLessThanOrEqual(4);
  });

  it("uses dynamic passing threshold from attempts", () => {
    // avg 65 > passing 60, no fails → healthy
    const s = makeStudent({
      attempts: [makeAttempt(65, true, 60), makeAttempt(65, true, 60)],
    });
    const report = buildStudentRisk([s]);
    const total = report.highRisk.length + report.atRisk.length + report.declining.length + report.noActivity.length;
    expect(total).toBe(0);
  });

  it("stats.avgPassingThreshold is the mean of attempt passingPercents", () => {
    const s = makeStudent({
      attempts: [makeAttempt(40, false, 60), makeAttempt(40, false, 80)],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk[0].stats.avgPassingThreshold).toBe(70);
  });
});
