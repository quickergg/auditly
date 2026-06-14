import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const QUESTIONS = [
  {
    id: "q1",
    prompt: "Which of the following is a primary key characteristic?",
    choices: { A: "Allows duplicates", B: "Uniquely identifies a row", C: "Can be null", D: "Optional field" },
  },
  {
    id: "q2",
    prompt: "What does VAT stand for?",
    choices: { A: "Value Added Tax", B: "Volume Aggregate Tariff", C: "Variable Amount Total", D: "None of the above" },
  },
];

describe("buildTagPrompt", () => {
  it("includes [id: ...] notation for each question", async () => {
    const { buildTagPrompt } = await import("../gemini-client");
    const prompt = buildTagPrompt(QUESTIONS);
    expect(prompt).toContain("[id: q1]");
    expect(prompt).toContain("[id: q2]");
  });

  it("includes choice text in the prompt", async () => {
    const { buildTagPrompt } = await import("../gemini-client");
    const prompt = buildTagPrompt(QUESTIONS);
    expect(prompt).toContain("Uniquely identifies a row");
    expect(prompt).toContain("Value Added Tax");
  });

  it("requests JSON with topic, difficulty, and cognitiveLevel fields", async () => {
    const { buildTagPrompt } = await import("../gemini-client");
    const prompt = buildTagPrompt(QUESTIONS);
    expect(prompt).toContain('"topic"');
    expect(prompt).toContain('"difficulty"');
    expect(prompt).toContain('"cognitiveLevel"');
  });

  it("includes all Bloom's levels in instructions", async () => {
    const { buildTagPrompt } = await import("../gemini-client");
    const prompt = buildTagPrompt(QUESTIONS);
    expect(prompt).toContain("Remember");
    expect(prompt).toContain("Create");
  });
});

describe("validateTagResponse", () => {
  it("normalizes lowercase difficulty to title case", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const raw = [{ id: "q1", topic: "DBMS", difficulty: "easy", cognitiveLevel: "Remember" }];
    const { results } = validateTagResponse(raw, [QUESTIONS[0]], 1);
    expect(results[0].aiDifficulty).toBe("Easy");
  });

  it("normalizes lowercase cognitiveLevel to title case", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const raw = [{ id: "q1", topic: "DBMS", difficulty: "Easy", cognitiveLevel: "apply" }];
    const { results } = validateTagResponse(raw, [QUESTIONS[0]], 1);
    expect(results[0].aiCognitiveLevel).toBe("Apply");
  });

  it("sets invalid difficulty to null and emits warning", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const raw = [{ id: "q1", topic: "DBMS", difficulty: "Extreme", cognitiveLevel: "Remember" }];
    const { results, warnings } = validateTagResponse(raw, [QUESTIONS[0]], 1);
    expect(results[0].aiDifficulty).toBeNull();
    expect(warnings.some(w => w.id === "q1" && w.reason.includes("difficulty"))).toBe(true);
  });

  it("sets invalid cognitiveLevel to null and emits warning", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const raw = [{ id: "q1", topic: "DBMS", difficulty: "Easy", cognitiveLevel: "Memorize" }];
    const { results, warnings } = validateTagResponse(raw, [QUESTIONS[0]], 1);
    expect(results[0].aiCognitiveLevel).toBeNull();
    expect(warnings.some(w => w.id === "q1" && w.reason.includes("cognitiveLevel"))).toBe(true);
  });

  it("fills missing question entries with all-null TagResult", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const { results } = validateTagResponse([], [QUESTIONS[0]], 1);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("q1");
    expect(results[0].topic).toBeNull();
    expect(results[0].aiDifficulty).toBeNull();
    expect(results[0].aiCognitiveLevel).toBeNull();
  });

  it("returns non-array response as null batch with warning", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const { results, warnings } = validateTagResponse("not an array", [QUESTIONS[0]], 1);
    expect(results[0].aiDifficulty).toBeNull();
    expect(warnings[0].reason).toContain("non-array");
  });

  it("ignores items with unknown ids", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const raw = [{ id: "unknown-id", topic: "X", difficulty: "Easy", cognitiveLevel: "Apply" }];
    const { results } = validateTagResponse(raw, [QUESTIONS[0]], 1);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("q1");
    expect(results[0].topic).toBeNull();
  });

  it("trims whitespace from topic string", async () => {
    const { validateTagResponse } = await import("../gemini-client");
    const raw = [{ id: "q1", topic: "  Database Management  ", difficulty: "Easy", cognitiveLevel: "Remember" }];
    const { results } = validateTagResponse(raw, [QUESTIONS[0]], 1);
    expect(results[0].topic).toBe("Database Management");
  });
});

describe("tagQuestions", () => {
  beforeEach(() => { vi.resetModules(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it("throws if GEMINI_API_KEY is not set", async () => {
    delete process.env.GEMINI_API_KEY;
    const { tagQuestions } = await import("../gemini-client");
    await expect(tagQuestions(QUESTIONS)).rejects.toThrow("GEMINI_API_KEY is not set");
  });

  it("returns tags for a happy-path response", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const mockResponse = JSON.stringify([
      { id: "q1", topic: "Database Management", difficulty: "Easy", cognitiveLevel: "Remember" },
      { id: "q2", topic: "Taxation", difficulty: "Medium", cognitiveLevel: "Understand" },
    ]);
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockReturnValue({
        getGenerativeModel: vi.fn().mockReturnValue({
          generateContent: vi.fn().mockResolvedValue({
            response: { text: () => mockResponse },
          }),
        }),
      }),
    }));
    const { tagQuestions } = await import("../gemini-client");
    const result = await tagQuestions(QUESTIONS);
    expect(result.tags).toHaveLength(2);
    expect(result.tags[0].topic).toBe("Database Management");
    expect(result.tags[0].aiDifficulty).toBe("Easy");
    expect(result.tags[0].aiCognitiveLevel).toBe("Remember");
    expect(result.warnings).toHaveLength(0);
  });

  it("returns null tags and warning on malformed JSON", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockReturnValue({
        getGenerativeModel: vi.fn().mockReturnValue({
          generateContent: vi.fn().mockResolvedValue({
            response: { text: () => "not json at all" },
          }),
        }),
      }),
    }));
    const { tagQuestions } = await import("../gemini-client");
    const result = await tagQuestions([QUESTIONS[0]]);
    expect(result.tags[0].aiDifficulty).toBeNull();
    expect(result.warnings[0].reason).toContain("malformed JSON");
  });

  it("retries once on timeout before falling back to nulls", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const generateContent = vi.fn().mockRejectedValue(new Error("timeout"));
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockReturnValue({
        getGenerativeModel: vi.fn().mockReturnValue({ generateContent }),
      }),
    }));
    const { tagQuestions } = await import("../gemini-client");
    const result = await tagQuestions([QUESTIONS[0]], 15, 1, 0);
    expect(generateContent).toHaveBeenCalledTimes(2); // initial + 1 retry
    expect(result.tags[0].aiDifficulty).toBeNull();
    expect(result.warnings[0].reason).toContain("timed out");
  });

  it("strips markdown fences from Gemini response", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fencedResponse = "```json\n[{\"id\":\"q1\",\"topic\":\"DB\",\"difficulty\":\"Easy\",\"cognitiveLevel\":\"Apply\"}]\n```";
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockReturnValue({
        getGenerativeModel: vi.fn().mockReturnValue({
          generateContent: vi.fn().mockResolvedValue({
            response: { text: () => fencedResponse },
          }),
        }),
      }),
    }));
    const { tagQuestions } = await import("../gemini-client");
    const result = await tagQuestions([QUESTIONS[0]]);
    expect(result.tags[0].aiDifficulty).toBe("Easy");
  });

  it("returns empty result for empty input", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.doMock("@google/generative-ai", () => ({
      GoogleGenerativeAI: vi.fn().mockReturnValue({
        getGenerativeModel: vi.fn().mockReturnValue({
          generateContent: vi.fn(),
        }),
      }),
    }));
    const { tagQuestions } = await import("../gemini-client");
    const result = await tagQuestions([]);
    expect(result.tags).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});
