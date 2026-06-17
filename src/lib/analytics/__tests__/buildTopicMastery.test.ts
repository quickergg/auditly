// src/lib/analytics/__tests__/buildTopicMastery.test.ts
import { describe, it, expect } from "vitest";
import { buildTopicMastery } from "../buildTopicMastery";
import type { AnswerRaw } from "../types";

function makeAnswer(overrides: Partial<AnswerRaw>): AnswerRaw {
  return {
    isCorrect:    overrides.isCorrect ?? true,
    topic:        overrides.topic ?? null,
    aiDifficulty: overrides.aiDifficulty ?? null,
    aiCognitive:  overrides.aiCognitive ?? null,
  };
}

describe("buildTopicMastery", () => {
  it("returns null topicMastery when no answers have a topic", () => {
    const answers = [makeAnswer({ isCorrect: true }), makeAnswer({ isCorrect: false })];
    const result = buildTopicMastery(answers);
    expect(result.topicMastery).toBeNull();
  });

  it("returns null difficultyMastery when no answers have aiDifficulty", () => {
    const answers = [makeAnswer({ topic: "Math" })];
    const result = buildTopicMastery(answers);
    expect(result.difficultyMastery).toBeNull();
  });

  it("returns null cognitiveMastery when no answers have aiCognitive", () => {
    const answers = [makeAnswer({ topic: "Math" })];
    const result = buildTopicMastery(answers);
    expect(result.cognitiveMastery).toBeNull();
  });

  it("computes accuracy correctly for topic groups", () => {
    const answers = [
      makeAnswer({ isCorrect: true,  topic: "Algebra" }),
      makeAnswer({ isCorrect: true,  topic: "Algebra" }),
      makeAnswer({ isCorrect: false, topic: "Algebra" }),
      makeAnswer({ isCorrect: true,  topic: "Geometry" }),
    ];
    const result = buildTopicMastery(answers);
    expect(result.topicMastery).not.toBeNull();
    const algebra = result.topicMastery!.find((e) => e.label === "Algebra")!;
    expect(algebra.accuracy).toBeCloseTo(2 / 3);
    expect(algebra.answerCount).toBe(3);
  });

  it("sorts worst-first (ascending accuracy)", () => {
    const answers = [
      makeAnswer({ isCorrect: false, topic: "Hard Topic" }),
      makeAnswer({ isCorrect: false, topic: "Hard Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Hard Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Easy Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Easy Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Easy Topic" }),
    ];
    const result = buildTopicMastery(answers);
    const labels = result.topicMastery!.map((e) => e.label);
    expect(labels[0]).toBe("Hard Topic");
  });

  it("flags smallSample when answerCount < MIN_MASTERY_ANSWERS (3)", () => {
    const answers = [
      makeAnswer({ isCorrect: true, topic: "Tiny" }),
      makeAnswer({ isCorrect: true, topic: "Tiny" }),
      makeAnswer({ isCorrect: true, topic: "Big" }),
      makeAnswer({ isCorrect: false, topic: "Big" }),
      makeAnswer({ isCorrect: true, topic: "Big" }),
    ];
    const result = buildTopicMastery(answers);
    const tiny = result.topicMastery!.find((e) => e.label === "Tiny")!;
    const big  = result.topicMastery!.find((e) => e.label === "Big")!;
    expect(tiny.smallSample).toBe(true);
    expect(big.smallSample).toBe(false);
  });

  it("never drops groups with insufficient answers (includes them as smallSample)", () => {
    const answers = [makeAnswer({ isCorrect: true, topic: "Solo" })];
    const result = buildTopicMastery(answers);
    expect(result.topicMastery).toHaveLength(1);
    expect(result.topicMastery![0].smallSample).toBe(true);
  });

  it("coverage.totalAnswers counts all answers including untagged", () => {
    const answers = [
      makeAnswer({ isCorrect: true,  topic: "Math" }),
      makeAnswer({ isCorrect: false }),
      makeAnswer({ isCorrect: true  }),
    ];
    const result = buildTopicMastery(answers);
    expect(result.coverage.totalAnswers).toBe(3);
  });

  it("coverage.taggedAnswers counts answers with at least one non-null dimension", () => {
    const answers = [
      makeAnswer({ topic: "Math" }),
      makeAnswer({ aiDifficulty: "Easy" }),
      makeAnswer({}),
    ];
    const result = buildTopicMastery(answers);
    expect(result.coverage.taggedAnswers).toBe(2);
  });

  it("handles empty answer array", () => {
    const result = buildTopicMastery([]);
    expect(result.topicMastery).toBeNull();
    expect(result.difficultyMastery).toBeNull();
    expect(result.cognitiveMastery).toBeNull();
    expect(result.coverage.totalAnswers).toBe(0);
  });
});
