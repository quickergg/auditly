import { describe, it, expect } from "vitest";
import { score } from "@/lib/scoring";

const key = new Map<string, "A" | "B" | "C" | "D" | "E">([
  ["q1", "A"],
  ["q2", "B"],
  ["q3", "C"],
  ["q4", "D"],
]);

describe("score()", () => {
  it("all correct → 100%, passed", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "q2", chosen: "B" },
        { questionId: "q3", chosen: "C" },
        { questionId: "q4", chosen: "D" },
      ],
      key,
      75
    );
    expect(r.rawScore).toBe(4);
    expect(r.percent).toBe(100);
    expect(r.passed).toBe(true);
    expect(r.marked.every((m) => m.isCorrect)).toBe(true);
  });

  it("half correct, threshold 50 → passed", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "q2", chosen: "A" },
        { questionId: "q3", chosen: "C" },
        { questionId: "q4", chosen: "A" },
      ],
      key,
      50
    );
    expect(r.rawScore).toBe(2);
    expect(r.percent).toBe(50);
    expect(r.passed).toBe(true);
  });

  it("threshold 75 with 50% correct → failed", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "q2", chosen: "A" },
        { questionId: "q3", chosen: "C" },
        { questionId: "q4", chosen: "A" },
      ],
      key,
      75
    );
    expect(r.passed).toBe(false);
  });

  it("null chosen counts as wrong", () => {
    const r = score(
      [
        { questionId: "q1", chosen: null },
        { questionId: "q2", chosen: "B" },
        { questionId: "q3", chosen: null },
        { questionId: "q4", chosen: null },
      ],
      key,
      75
    );
    expect(r.rawScore).toBe(1);
    expect(r.percent).toBe(25);
    expect(r.passed).toBe(false);
  });

  it("empty key → 0%, not passed", () => {
    const r = score([], new Map(), 75);
    expect(r.rawScore).toBe(0);
    expect(r.percent).toBe(0);
    expect(r.passed).toBe(false);
  });

  it("answer for unknown question is ignored, missing question is wrong", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "qX", chosen: "A" },
      ],
      key,
      75
    );
    expect(r.rawScore).toBe(1);
    expect(r.percent).toBe(25);
  });
});
