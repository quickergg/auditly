import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildPrompt,
  validateChunkResponse,
  type QuestionInput,
} from "../gemini-client";

// ── buildPrompt ───────────────────────────────────────────────────────────────

describe("buildPrompt", () => {
  const questions: QuestionInput[] = [
    { id: "abc", prompt: "What is X?", choices: { A: "Alpha", B: "Beta" } },
    { id: "def", prompt: "What is Y?", choices: { A: "One", B: "Two", C: "Three" } },
  ];

  it("includes the question id in brackets", () => {
    expect(buildPrompt(questions)).toContain("[id: abc]");
    expect(buildPrompt(questions)).toContain("[id: def]");
  });

  it("includes the prompt text", () => {
    expect(buildPrompt(questions)).toContain("What is X?");
  });

  it("includes all choices", () => {
    const p = buildPrompt(questions);
    expect(p).toContain("A. Alpha");
    expect(p).toContain("B. Beta");
    expect(p).toContain("C. Three");
  });

  it("includes the JSON format instructions", () => {
    expect(buildPrompt(questions)).toContain('"answer"');
    expect(buildPrompt(questions)).toContain("Return ONLY valid JSON");
  });
});

// ── validateChunkResponse ─────────────────────────────────────────────────────

describe("validateChunkResponse", () => {
  const questions: QuestionInput[] = [
    { id: "q1", prompt: "Q1?", choices: { A: "Opt A", B: "Opt B", C: "Opt C" } },
    { id: "q2", prompt: "Q2?", choices: { A: "Opt A", B: "Opt B" } },
  ];

  it("accepts valid uppercase letter in choices", () => {
    const raw = [{ id: "q1", answer: "B" }, { id: "q2", answer: "A" }];
    const { results } = validateChunkResponse(raw, questions, 1);
    expect(results.find((r) => r.id === "q1")?.suggestedChoice).toBe("B");
    expect(results.find((r) => r.id === "q2")?.suggestedChoice).toBe("A");
  });

  it("normalizes lowercase letter to uppercase", () => {
    const raw = [{ id: "q1", answer: "c" }];
    const { results } = validateChunkResponse(raw, questions, 1);
    expect(results.find((r) => r.id === "q1")?.suggestedChoice).toBe("C");
  });

  it("rejects letter not in choices for that question", () => {
    // q2 only has A and B — D is invalid
    const raw = [{ id: "q2", answer: "D" }];
    const { results } = validateChunkResponse(raw, questions, 1);
    expect(results.find((r) => r.id === "q2")?.suggestedChoice).toBeNull();
  });

  it("normalizes explicit null answer to null", () => {
    const raw = [{ id: "q1", answer: null }];
    const { results } = validateChunkResponse(raw, questions, 1);
    expect(results.find((r) => r.id === "q1")?.suggestedChoice).toBeNull();
  });

  it("fills missing questions with null", () => {
    // Gemini only returned q1, not q2
    const raw = [{ id: "q1", answer: "A" }];
    const { results } = validateChunkResponse(raw, questions, 1);
    expect(results.find((r) => r.id === "q2")?.suggestedChoice).toBeNull();
  });

  it("handles non-array input gracefully", () => {
    const { results, warnings } = validateChunkResponse("bad", questions, 1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].chunk).toBe(1);
    results.forEach((r) => expect(r.suggestedChoice).toBeNull());
  });

  it("ignores entries with unknown ids", () => {
    const raw = [{ id: "unknown-id", answer: "A" }];
    const { results } = validateChunkResponse(raw, questions, 1);
    // both q1 and q2 should be null since neither was returned
    results.forEach((r) => expect(r.suggestedChoice).toBeNull());
  });
});

// ── suggestAnswers (mocked SDK) ───────────────────────────────────────────────

describe("suggestAnswers", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.GEMINI_API_KEY = "test-key";
  });

  it("returns null suggestions and a warning when Gemini returns malformed JSON", async () => {
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: vi.fn().mockResolvedValue({
            response: { text: () => "not json at all" },
          }),
        }),
      })),
    }));
    const { suggestAnswers } = await import("../gemini-client");
    const questions: QuestionInput[] = [
      { id: "x1", prompt: "Q?", choices: { A: "One", B: "Two" } },
    ];
    const result = await suggestAnswers(questions);
    expect(result.suggestions[0].suggestedChoice).toBeNull();
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0].reason).toMatch(/malformed/i);
  });

  it("throws when GEMINI_API_KEY is not set", async () => {
    delete process.env.GEMINI_API_KEY;
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn(),
    }));
    const { suggestAnswers } = await import("../gemini-client");
    await expect(suggestAnswers([])).rejects.toThrow("GEMINI_API_KEY");
  });
});
