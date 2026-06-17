import { describe, it, expect } from "vitest";
import { examQualityRule } from "../examQuality";
import type { InsightContext } from "../../types";
import type { ExamQualityResult } from "@/lib/analytics/types";

function makeExam(id: string, flaggedCount: number): ExamQualityResult {
  return {
    examId: id,
    examTitle: `Exam ${id}`,
    totalQuestions: 10,
    flaggedCount,
    healthyCount: 10 - flaggedCount,
    uncheckedCount: 0,
    questions: [],
  };
}

function makeCtx(quality: ExamQualityResult[]): InsightContext {
  return {
    scope: { type: "institution" },
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality,
    },
  };
}

describe("examQualityRule", () => {
  it("returns null when bundle.quality is empty", () => {
    expect(examQualityRule.evaluate(makeCtx([]))).toBeNull();
  });

  it("returns null when no exam has flaggedCount > 0", () => {
    expect(examQualityRule.evaluate(makeCtx([makeExam("e1", 0), makeExam("e2", 0)]))).toBeNull();
  });

  it("fires warning when ratio <= 0.5 (1 of 2 exams flagged)", () => {
    const result = examQualityRule.evaluate(makeCtx([makeExam("e1", 3), makeExam("e2", 0)]));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("warning");
    expect(result!.kind).toBe("exam_quality");
    expect(result!.data).toEqual({
      affectedExamCount: 1,
      totalExamCount: 2,
      examIds: ["e1"],
    });
  });

  it("fires warning at exactly 0.5 ratio (2 of 4 flagged)", () => {
    const result = examQualityRule.evaluate(makeCtx([
      makeExam("e1", 1), makeExam("e2", 1), makeExam("e3", 0), makeExam("e4", 0),
    ]));
    expect(result!.severity).toBe("warning");
    expect(result!.data.affectedExamCount).toBe(2);
  });

  it("fires critical when ratio > 0.5 (3 of 4 exams flagged)", () => {
    const result = examQualityRule.evaluate(makeCtx([
      makeExam("e1", 2), makeExam("e2", 1), makeExam("e3", 3), makeExam("e4", 0),
    ]));
    expect(result!.severity).toBe("critical");
    expect(result!.data.affectedExamCount).toBe(3);
    expect(result!.data.examIds).toEqual(["e1", "e2", "e3"]);
  });

  it("fires critical when all exams flagged (ratio === 1)", () => {
    const result = examQualityRule.evaluate(makeCtx([makeExam("e1", 1), makeExam("e2", 2)]));
    expect(result!.severity).toBe("critical");
    expect(result!.data.totalExamCount).toBe(2);
    expect(result!.data.affectedExamCount).toBe(2);
  });

  it("has correct metadata", () => {
    expect(examQualityRule.id).toBe("exam_quality");
    expect(examQualityRule.priority).toBe(70);
    expect(examQualityRule.supportedScopes).toEqual(["institution", "faculty", "class", "exam"]);
  });
});
