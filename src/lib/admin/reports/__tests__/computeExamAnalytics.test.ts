import { describe, it, expect } from "vitest";
import { computeExamAnalytics } from "@/lib/admin/reports/analytics/computeExamAnalytics";
import type { ExamRaw } from "@/lib/admin/reports/types";

const baseExam: ExamRaw["exam"] = {
  title: "Midterm",
  totalItems: 50,
  passingPercent: 75,
  publishedAt: null,
  class: { name: "BSA-4A", code: "BSA4A-2025", academicYear: "2025-2026" },
  faculty: { firstName: "Jane", lastName: "Santos" },
};

const makeAttempt = (
  studentNumber: string,
  percent: number | null,
  passed: boolean | null
): ExamRaw["attempts"][number] => ({
  student: { studentNumber, firstName: "Test", lastName: "Student", yearLevel: 4 },
  score: percent !== null ? Math.round((percent / 100) * 50) : null,
  percent,
  passed,
});

const makeQuestion = (
  number: number,
  correctCount: number,
  totalAnswers: number
): ExamRaw["questions"][number] => ({
  number,
  topic: null,
  aiDifficulty: null,
  correctCount,
  totalAnswers,
});

describe("computeExamAnalytics()", () => {
  it("computes correct stats for a basic case", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [
        makeAttempt("2021-0001", 80, true),
        makeAttempt("2021-0002", 60, false),
        makeAttempt("2021-0003", 90, true),
      ],
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.stats.attemptCount).toBe(3);
    expect(result.stats.passCount).toBe(2);
    expect(result.stats.failCount).toBe(1);
    expect(result.stats.avgPercent).toBeCloseTo(76.67, 1);
    expect(result.stats.passRate).toBeCloseTo(66.67, 1);
  });

  it("returns null avgPercent and passRate when no attempts", () => {
    const raw: ExamRaw = { exam: baseExam, attempts: [], questions: [] };
    const result = computeExamAnalytics(raw);
    expect(result.stats.avgPercent).toBeNull();
    expect(result.stats.passRate).toBeNull();
    expect(result.stats.attemptCount).toBe(0);
  });

  it("assigns correct insightBadge — Strong when percent >= 85", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [makeAttempt("2021-0001", 90, true)],
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perAttempt[0].insightBadge).toBe("Strong");
  });

  it("assigns correct insightBadge — Needs Review when percent < passingPercent - 15", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [makeAttempt("2021-0001", 55, false)], // 75 - 15 = 60, so 55 < 60 → Needs Review
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perAttempt[0].insightBadge).toBe("Needs Review");
  });

  it("sets insightBadge to null when percent is null", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [makeAttempt("2021-0001", null, null)],
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perAttempt[0].insightBadge).toBeNull();
  });

  it("computes difficultyIndex as correctCount / totalAnswers", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [],
      questions: [makeQuestion(1, 30, 40)],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perQuestion[0].difficultyIndex).toBeCloseTo(0.75);
  });

  it("sets difficultyIndex to 0 when totalAnswers is 0 (no division by zero)", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [],
      questions: [makeQuestion(1, 0, 0)],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perQuestion[0].difficultyIndex).toBe(0);
  });
});
