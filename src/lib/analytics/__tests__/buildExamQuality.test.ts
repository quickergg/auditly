// src/lib/analytics/__tests__/buildExamQuality.test.ts
import { describe, it, expect } from "vitest";
import { buildExamQuality } from "../buildExamQuality";
import type { ExamRaw, QuestionRaw } from "../types";

function makeExam(questions: QuestionRaw[], id = "e1"): ExamRaw {
  return { id, title: `Exam ${id}`, questions };
}

function makeQuestion(number: number, correctCount: number, totalAnswers: number): QuestionRaw {
  return { number, correctCount, totalAnswers };
}

describe("buildExamQuality", () => {
  it("flags too_difficult when difficultyIndex <= 0.20 and totalAnswers >= 5", () => {
    const exam = makeExam([makeQuestion(1, 1, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("too_difficult");
    expect(result.questions[0].explanation).toMatch(/Too Difficult/);
  });

  it("flags too_easy when difficultyIndex >= 0.90 and totalAnswers >= 5", () => {
    const exam = makeExam([makeQuestion(1, 9, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("too_easy");
    expect(result.questions[0].explanation).toMatch(/Too Easy/);
  });

  it("flags healthy when index is 0.21–0.89 and totalAnswers >= 5", () => {
    const exam = makeExam([makeQuestion(1, 5, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("healthy");
  });

  it("flags unchecked when totalAnswers < 5", () => {
    const exam = makeExam([makeQuestion(1, 3, 4)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("unchecked");
    expect(result.questions[0].explanation).toMatch(/Insufficient data/);
  });

  it("flags unchecked when totalAnswers === 0", () => {
    const exam = makeExam([makeQuestion(1, 0, 0)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("unchecked");
  });

  it("unchecked questions are NOT included in flaggedCount", () => {
    const exam = makeExam([
      makeQuestion(1, 0, 3),
      makeQuestion(2, 1, 10),
    ]);
    const [result] = buildExamQuality([exam]);
    expect(result.flaggedCount).toBe(1);
    expect(result.uncheckedCount).toBe(1);
  });

  it("flaggedCount counts only too_easy + too_difficult", () => {
    const exam = makeExam([
      makeQuestion(1, 1, 10),
      makeQuestion(2, 9, 10),
      makeQuestion(3, 5, 10),
    ]);
    const [result] = buildExamQuality([exam]);
    expect(result.flaggedCount).toBe(2);
    expect(result.healthyCount).toBe(1);
  });

  it("returns one result per exam", () => {
    const exams = [
      makeExam([makeQuestion(1, 5, 10)], "e1"),
      makeExam([makeQuestion(1, 1, 10)], "e2"),
    ];
    const results = buildExamQuality(exams);
    expect(results).toHaveLength(2);
    expect(results[0].examId).toBe("e1");
    expect(results[1].examId).toBe("e2");
  });

  it("explanation includes the formatted difficultyIndex", () => {
    const exam = makeExam([makeQuestion(1, 2, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].explanation).toContain("0.20");
  });

  it("totalQuestions reflects the number of questions in the exam", () => {
    const exam = makeExam([
      makeQuestion(1, 5, 10),
      makeQuestion(2, 5, 10),
      makeQuestion(3, 5, 10),
    ]);
    const [result] = buildExamQuality([exam]);
    expect(result.totalQuestions).toBe(3);
  });

  it("handles exam with no questions", () => {
    const exam = makeExam([]);
    const [result] = buildExamQuality([exam]);
    expect(result.totalQuestions).toBe(0);
    expect(result.flaggedCount).toBe(0);
    expect(result.healthyCount).toBe(0);
    expect(result.uncheckedCount).toBe(0);
  });

  it("unchecked explanation uses singular 'answer' when totalAnswers === 1", () => {
    const exam = makeExam([makeQuestion(1, 1, 1)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].explanation).toMatch(/1 answer[^s]/);
  });
});
