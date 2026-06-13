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

  it("happy path: valid JSON returned → suggestions populated correctly", async () => {
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify([
                  { id: "q1", answer: "B" },
                  { id: "q2", answer: "A" },
                ]),
            },
          }),
        }),
      })),
    }));
    const { suggestAnswers } = await import("../gemini-client");
    const questions: QuestionInput[] = [
      { id: "q1", prompt: "Q1?", choices: { A: "One", B: "Two" } },
      { id: "q2", prompt: "Q2?", choices: { A: "Yes", B: "No" } },
    ];
    const result = await suggestAnswers(questions);
    expect(result.warnings).toHaveLength(0);
    expect(result.suggestions.find((s) => s.id === "q1")?.suggestedChoice).toBe("B");
    expect(result.suggestions.find((s) => s.id === "q2")?.suggestedChoice).toBe("A");
  });

  it("multi-chunk: splits questions and concatenates results", async () => {
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: vi.fn().mockImplementation((_prompt: string) =>
            Promise.resolve({
              response: {
                text: () => {
                  // Extract the id from the prompt and return a valid answer
                  const match = _prompt.match(/\[id: (\w+)\]/);
                  const id = match ? match[1] : "unknown";
                  return JSON.stringify([{ id, answer: "A" }]);
                },
              },
            })
          ),
        }),
      })),
    }));
    const { suggestAnswers } = await import("../gemini-client");
    const questions: QuestionInput[] = [
      { id: "qa", prompt: "Q A?", choices: { A: "Yes", B: "No" } },
      { id: "qb", prompt: "Q B?", choices: { A: "Yes", B: "No" } },
    ];
    // chunkSize=1 forces two separate API calls
    const result = await suggestAnswers(questions, 1);
    expect(result.suggestions).toHaveLength(2);
    expect(result.suggestions[0].id).toBe("qa");
    expect(result.suggestions[1].id).toBe("qb");
  });

  it("empty input: returns empty arrays without calling API", async () => {
    const generateContent = vi.fn();
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
        getGenerativeModel: () => ({ generateContent }),
      })),
    }));
    const { suggestAnswers } = await import("../gemini-client");
    const result = await suggestAnswers([]);
    expect(result.suggestions).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("network error: emits a warning and returns nulls", async () => {
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: vi.fn().mockRejectedValue(new Error("Network error")),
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
    expect(result.warnings[0].reason).toContain("failed");
  });

  it("timeout: emits a timeout warning and returns nulls", async () => {
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: vi.fn().mockImplementation(
            () => new Promise(() => { /* never resolves */ })
          ),
        }),
      })),
    }));
    const { suggestAnswers } = await import("../gemini-client");
    const questions: QuestionInput[] = [
      { id: "t1", prompt: "Q?", choices: { A: "One", B: "Two" } },
    ];
    // timeoutMs=1 forces immediate timeout
    const result = await suggestAnswers(questions, 15, 1);
    expect(result.suggestions[0].suggestedChoice).toBeNull();
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0].reason).toMatch(/timed out/i);
  });
});
