import { describe, it, expect } from "vitest";
import { parseText, parseCsv } from "../import-questions-parser";

// ── parseText ────────────────────────────────────────────────────────────────

describe("parseText", () => {
  it("returns empty result for empty string", () => {
    const r = parseText("");
    expect(r.questions).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
  });

  it("extracts questions with choices on separate lines", () => {
    const text = [
      "1. What is 2 + 2?",
      "A. 1",
      "B. 2",
      "C. 3",
      "D. 4",
      "",
      "2. What color is the sky?",
      "A. Red",
      "B. Blue",
      "C. Green",
      "D. Yellow",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(2);
    expect(r.questions[0].prompt).toBe("What is 2 + 2?");
    expect(r.questions[0].choices).toEqual({ A: "1", B: "2", C: "3", D: "4" });
    expect(r.questions[0].correctChoice).toBeNull();
    expect(r.questions[1].prompt).toBe("What color is the sky?");
  });

  it("extracts inline choices from a single line", () => {
    const text = [
      "1. What is 2 + 2?",
      "A. 1   B. 2   C. 3   D. 4",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].choices).toEqual({ A: "1", B: "2", C: "3", D: "4" });
  });

  it("concatenates multi-line question prompts", () => {
    const text = [
      "1. This is a long question",
      "that continues on the next line?",
      "A. Yes",
      "B. No",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions[0].prompt).toBe("This is a long question that continues on the next line?");
  });

  it("treats unmatched lines as continuations of the current buffer", () => {
    const text = [
      "1. Question one?",
      "A. First choice",
      "some extra text here",
      "B. Second choice",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].choices["A"]).toContain("First choice");
    expect(r.questions[0].choices["A"]).toContain("some extra text here");
    expect(r.questions[0].choices["B"]).toBe("Second choice");
  });

  it("skips questions with fewer than 2 choices and emits critical warning", () => {
    const text = [
      "1. Only one choice?",
      "A. Just this",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(0);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].severity).toBe("critical");
    expect(r.warnings[0].source).toContain("1");
  });

  it("skips questions with empty prompt and emits critical warning", () => {
    const text = [
      "1.",
      "A. Yes",
      "B. No",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(0);
    expect(r.warnings[0].severity).toBe("critical");
  });

  it("keeps both questions when source has duplicate number, emits warning", () => {
    const text = [
      "1. First version?",
      "A. A",
      "B. B",
      "",
      "1. Duplicate version?",
      "A. X",
      "B. Y",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(2);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].severity).toBe("warning");
    expect(r.warnings[0].reason).toContain("1");
  });

  it("recognizes (A) parenthesis label format", () => {
    const text = [
      "1. Question?",
      "(A) Choice A",
      "(B) Choice B",
      "(C) Choice C",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions[0].choices).toEqual({ A: "Choice A", B: "Choice B", C: "Choice C" });
  });

  it("recognizes A) label format", () => {
    const text = [
      "1. Question?",
      "A) Choice A",
      "B) Choice B",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions[0].choices).toEqual({ A: "Choice A", B: "Choice B" });
  });

  it("supports more than 5 choices", () => {
    const text = [
      "1. Question with 6 choices?",
      "A. One",
      "B. Two",
      "C. Three",
      "D. Four",
      "E. Five",
      "F. Six",
    ].join("\n");
    const r = parseText(text);
    expect(Object.keys(r.questions[0].choices)).toHaveLength(6);
    expect(r.questions[0].choices["F"]).toBe("Six");
  });

  it("ignores text before the first question number", () => {
    const text = [
      "Exam Title",
      "Some instructions here.",
      "1. Question?",
      "A. Yes",
      "B. No",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].prompt).toBe("Question?");
  });
});

// ── parseCsv ─────────────────────────────────────────────────────────────────

describe("parseCsv", () => {
  it("parses a basic CSV row into question + choices", () => {
    const r = parseCsv("What is 2+2?,1,2,3,4");
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].prompt).toBe("What is 2+2?");
    expect(r.questions[0].choices).toEqual({ A: "1", B: "2", C: "3", D: "4" });
    expect(r.questions[0].correctChoice).toBeNull();
  });

  it("handles quoted values with commas", () => {
    const r = parseCsv('"Question with, comma",Choice A,Choice B');
    expect(r.questions[0].prompt).toBe("Question with, comma");
    expect(r.questions[0].choices).toEqual({ A: "Choice A", B: "Choice B" });
  });

  it("skips rows with fewer than 2 choices and emits critical warning", () => {
    const r = parseCsv("Question,Only one choice");
    expect(r.questions).toHaveLength(0);
    expect(r.warnings[0].severity).toBe("critical");
  });

  it("skips blank rows silently", () => {
    const r = parseCsv("Q1,A,B\n\nQ2,A,B");
    expect(r.questions).toHaveLength(2);
    expect(r.warnings).toHaveLength(0);
  });

  it("skips rows with empty prompt and emits critical warning", () => {
    const r = parseCsv(",A,B,C");
    expect(r.questions).toHaveLength(0);
    expect(r.warnings[0].severity).toBe("critical");
  });

  it("maps columns beyond E to subsequent letters", () => {
    const r = parseCsv("Question?,A,B,C,D,E,F");
    expect(Object.keys(r.questions[0].choices)).toHaveLength(6);
    expect(r.questions[0].choices["F"]).toBe("F");
  });
});

// ── Real-world PDF format regression tests ───────────────────────────────────

describe("parseText — real-world PDF patterns", () => {
  it("splits 2-column choices separated by single space (A+C on same line)", () => {
    const text = `1. What is X?
A. Necessity Theory C. Piercing the Veil
B. Doctrine of Symbiotic Relationship D. Lifeblood Doctrine`;
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    const choices = r.questions[0].choices;
    expect(choices["A"]).toBe("Necessity Theory");
    expect(choices["B"]).toBe("Doctrine of Symbiotic Relationship");
    expect(choices["C"]).toBe("Piercing the Veil");
    expect(choices["D"]).toBe("Lifeblood Doctrine");
  });

  it("does not append section headers to choice text", () => {
    const text = `1. What is X?
A. Alpha B. Beta C. Gamma D. Delta
PART II – Some Section
2. What is Y?
A. One B. Two C. Three D. Four`;
    const r = parseText(text);
    expect(r.questions).toHaveLength(2);
    // Choice D of Q1 must not contain the section header
    expect(r.questions[0].choices["D"]).toBe("Delta");
    expect(r.questions[1].choices["A"]).toBe("One");
  });

  it("handles 5-choice questions where each choice is on its own line", () => {
    const text = `1. Which is NOT a requisite?
A. First requisite.
B. Second requisite.
C. Third requisite.
D. Fourth requisite.
E. Fifth requisite.`;
    const r = parseText(text);
    expect(Object.keys(r.questions[0].choices)).toHaveLength(5);
    expect(r.questions[0].choices["E"]).toBe("Fifth requisite.");
  });

  it("handles end-of-examination marker without polluting last question", () => {
    const text = `1. What is X?
A. Alpha B. Beta C. Gamma D. Delta
–– End of Examination ––`;
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].choices["D"]).toBe("Delta");
  });
});
