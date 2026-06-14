import { GoogleGenerativeAI } from "@google/generative-ai";

// ── Types ─────────────────────────────────────────────────────────────────────

export type QuestionInput = {
  id: string;
  prompt: string;
  choices: Record<string, string>; // { A: "Option text", B: "...", ... }
};

export type SuggestionResult = {
  id: string;
  suggestedChoice: string | null;
};

export type ChunkWarning = {
  id?: string;
  chunk: number;
  reason: string;
};

export type SuggestAnswersResult = {
  suggestions: SuggestionResult[];
  warnings: ChunkWarning[];
};

export type TagInput = {
  id: string;
  prompt: string;
  choices: Record<string, string>;
};

export type TagResult = {
  id: string;
  topic: string | null;
  aiDifficulty: string | null;
  aiCognitiveLevel: string | null;
};

export type TagWarning = {
  id?: string;
  chunk: number;
  reason: string;
};

export type TagQuestionsResult = {
  tags: TagResult[];
  warnings: TagWarning[];
};

export const CHUNK_SIZE = 15;
const SUGGEST_TIMEOUT_MS = 15_000;
const TAG_TIMEOUT_MS = 60_000;

const DIFFICULTY_VALUES = ["Easy", "Medium", "Hard"] as const;
const COGNITIVE_VALUES = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"] as const;

function findEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== "string") return null;
  const lower = value.trim().toLowerCase();
  return allowed.find((a) => a.toLowerCase() === lower) ?? null;
}

// ── Prompt builder ────────────────────────────────────────────────────────────

export function buildPrompt(questions: QuestionInput[]): string {
  const qLines = questions
    .map((q, i) => {
      const choiceLines = Object.entries(q.choices)
        .map(([k, v]) => `   ${k}. ${v}`)
        .join("\n");
      return `${i + 1}. [id: ${q.id}] ${q.prompt}\n${choiceLines}`;
    })
    .join("\n\n");

  return `You are answering multiple-choice exam questions.
For each question, select the single best answer from the provided choices.

Return ONLY valid JSON — no explanation, no markdown, no extra keys.

Format:
[
  { "id": "<string>", "answer": "<letter>" | null }
]

Rules:
- "answer" must be exactly one of the provided choice letters (e.g. "A", "B", "C", "D", "E")
- Use null if you cannot determine the correct answer
- Do not include any text outside the JSON array
- Do not include explanations or extra keys

Questions:
${qLines}`;
}

// ── Tag prompt builder ────────────────────────────────────────────────────────

export function buildTagPrompt(questions: TagInput[]): string {
  const qLines = questions
    .map((q, i) => {
      const choiceLines = Object.entries(q.choices)
        .map(([k, v]) => `   ${k}. ${v}`)
        .join("\n");
      return `${i + 1}. [id: ${q.id}] ${q.prompt}\n${choiceLines}`;
    })
    .join("\n\n");

  return `You are categorizing multiple-choice exam questions for academic analytics.
For each question provide: the academic topic, difficulty level, and Bloom's cognitive level.

Return ONLY valid JSON — no explanation, no markdown, no extra keys.

Format:
[
  { "id": "<string>", "topic": "<subject area>", "difficulty": "Easy" | "Medium" | "Hard", "cognitiveLevel": "Remember" | "Understand" | "Apply" | "Analyze" | "Evaluate" | "Create" }
]

Rules:
- "topic": concise academic subject (e.g. "Taxation Law", "Database Management", "Computer Networks")
- "difficulty": Easy = recall/basic understanding, Medium = application/analysis, Hard = evaluation/synthesis
- "cognitiveLevel": use Bloom's taxonomy levels exactly as shown above
- Use null for any field you cannot determine with confidence
- Do not include text outside the JSON array

Questions:
${qLines}`;
}

// ── Response validation ───────────────────────────────────────────────────────

export function validateChunkResponse(
  raw: unknown,
  questions: QuestionInput[],
  chunkIdx: number
): { results: SuggestionResult[]; warnings: ChunkWarning[] } {
  const warnings: ChunkWarning[] = [];
  const byId = new Map(questions.map((q) => [q.id, q]));

  if (!Array.isArray(raw)) {
    warnings.push({
      chunk: chunkIdx,
      reason: `Chunk ${chunkIdx} returned non-array response — answers set to null.`,
    });
    return {
      results: questions.map((q) => ({ id: q.id, suggestedChoice: null })),
      warnings,
    };
  }

  const resultMap = new Map<string, string | null>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const { id, answer } = item as Record<string, unknown>;
    if (typeof id !== "string") continue;
    const q = byId.get(id);
    if (!q) continue;
    const letter =
      typeof answer === "string" ? answer.trim().toUpperCase() : null;
    resultMap.set(id, letter !== null && letter in q.choices ? letter : null);
  }

  const results: SuggestionResult[] = questions.map((q) => ({
    id: q.id,
    suggestedChoice: resultMap.get(q.id) ?? null,
  }));

  return { results, warnings };
}

// ── Tag response validation ───────────────────────────────────────────────────

export function validateTagResponse(
  raw: unknown,
  questions: TagInput[],
  chunkIdx: number
): { results: TagResult[]; warnings: TagWarning[] } {
  const warnings: TagWarning[] = [];
  const byId = new Map(questions.map((q) => [q.id, q]));

  if (!Array.isArray(raw)) {
    warnings.push({
      chunk: chunkIdx,
      reason: `Chunk ${chunkIdx} returned non-array response — tags set to null.`,
    });
    return {
      results: questions.map((q) => ({ id: q.id, topic: null, aiDifficulty: null, aiCognitiveLevel: null })),
      warnings,
    };
  }

  const resultMap = new Map<string, Omit<TagResult, "id">>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const { id, topic, difficulty, cognitiveLevel } = item as Record<string, unknown>;
    if (typeof id !== "string" || !byId.has(id)) continue;

    const normDifficulty = findEnum(difficulty, DIFFICULTY_VALUES);
    const normCognitive = findEnum(cognitiveLevel, COGNITIVE_VALUES);

    if (difficulty != null && normDifficulty === null) {
      warnings.push({ id, chunk: chunkIdx, reason: `Question ${id}: invalid difficulty "${difficulty}" — set to null.` });
    }
    if (cognitiveLevel != null && normCognitive === null) {
      warnings.push({ id, chunk: chunkIdx, reason: `Question ${id}: invalid cognitiveLevel "${cognitiveLevel}" — set to null.` });
    }

    resultMap.set(id, {
      topic: typeof topic === "string" && topic.trim() ? topic.trim() : null,
      aiDifficulty: normDifficulty,
      aiCognitiveLevel: normCognitive,
    });
  }

  const results: TagResult[] = questions.map((q) => ({
    id: q.id,
    ...(resultMap.get(q.id) ?? { topic: null, aiDifficulty: null, aiCognitiveLevel: null }),
  }));

  return { results, warnings };
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function suggestAnswers(
  questions: QuestionInput[],
  chunkSize = CHUNK_SIZE,
  timeoutMs = SUGGEST_TIMEOUT_MS
): Promise<SuggestAnswersResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  // Split into chunks
  const chunks: QuestionInput[][] = [];
  for (let i = 0; i < questions.length; i += chunkSize) {
    chunks.push(questions.slice(i, i + chunkSize));
  }

  const allSuggestions: SuggestionResult[] = [];
  const allWarnings: ChunkWarning[] = [];

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunk = chunks[chunkIdx];
    const prompt = buildPrompt(chunk);
    const displayIdx = chunkIdx + 1;

    let rawText: string;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timerId = setTimeout(
          () => reject(new Error("timeout")),
          timeoutMs
        );
      });
      const result = await Promise.race([
        model.generateContent(prompt),
        timeoutPromise,
      ]);
      rawText = result.response.text();
    } catch (err) {
      const isTimeout =
        err instanceof Error && err.message === "timeout";
      const reason = isTimeout
        ? `Chunk ${displayIdx} timed out after ${timeoutMs / 1000}s — answers set to null.`
        : `Chunk ${displayIdx} failed: ${String(err)}`;
      console.error(`[gemini-client] chunk ${displayIdx} error:`, err);
      allWarnings.push({ chunk: displayIdx, reason });
      allSuggestions.push(...chunk.map((q) => ({ id: q.id, suggestedChoice: null })));
      continue;
    } finally {
      clearTimeout(timerId);
    }

    let parsed: unknown;
    try {
      // Strip markdown code fences Gemini sometimes adds despite instructions
      const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      const cleaned = (fenceMatch ? fenceMatch[1] : rawText).trim();
      parsed = JSON.parse(cleaned);
    } catch {
      console.error(
        `[gemini-client] chunk ${displayIdx} JSON parse failed. Raw (truncated):`,
        rawText.slice(0, 500)
      );
      allWarnings.push({
        chunk: displayIdx,
        reason: `Chunk ${displayIdx} returned malformed JSON — answers set to null.`,
      });
      allSuggestions.push(
        ...chunk.map((q) => ({ id: q.id, suggestedChoice: null }))
      );
      continue;
    }

    const { results, warnings } = validateChunkResponse(parsed, chunk, displayIdx);
    allSuggestions.push(...results);
    allWarnings.push(...warnings);
  }

  return { suggestions: allSuggestions, warnings: allWarnings };
}

// ── Tag questions ─────────────────────────────────────────────────────────────

export async function tagQuestions(
  questions: TagInput[],
  chunkSize = CHUNK_SIZE,
  timeoutMs = TAG_TIMEOUT_MS,
  retryDelayMs = 3000
): Promise<TagQuestionsResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

  if (questions.length === 0) return { tags: [], warnings: [] };

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  const chunks: TagInput[][] = [];
  for (let i = 0; i < questions.length; i += chunkSize) {
    chunks.push(questions.slice(i, i + chunkSize));
  }

  const allTags: TagResult[] = [];
  const allWarnings: TagWarning[] = [];

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunk = chunks[chunkIdx];
    const prompt = buildTagPrompt(chunk);
    const displayIdx = chunkIdx + 1;

    let rawText = "";
    let success = false;
    let lastErr: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, retryDelayMs));
      let timerId: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timerId = setTimeout(() => reject(new Error("timeout")), timeoutMs);
        });
        const result = await Promise.race([model.generateContent(prompt), timeoutPromise]);
        rawText = result.response.text();
        success = true;
        break;
      } catch (err) {
        lastErr = err;
        const isRetryable =
          err instanceof Error &&
          (err.message === "timeout" || String(err).includes("429"));
        if (!isRetryable) break;
        if (attempt === 0) {
          console.warn(`[gemini-client] tag chunk ${displayIdx} attempt 1 failed, retrying:`, err);
        }
      } finally {
        clearTimeout(timerId);
      }
    }

    if (!success) {
      const isTimeout = lastErr instanceof Error && lastErr.message === "timeout";
      const reason = isTimeout
        ? `Chunk ${displayIdx} timed out — tags set to null.`
        : `Chunk ${displayIdx} failed: ${String(lastErr)}`;
      console.error(`[gemini-client] tag chunk ${displayIdx} error:`, lastErr);
      allWarnings.push({ chunk: displayIdx, reason });
      allTags.push(...chunk.map((q) => ({ id: q.id, topic: null, aiDifficulty: null, aiCognitiveLevel: null })));
      continue;
    }

    let parsed: unknown;
    try {
      const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      const cleaned = (fenceMatch ? fenceMatch[1] : rawText).trim();
      parsed = JSON.parse(cleaned);
    } catch {
      console.error(`[gemini-client] tag chunk ${displayIdx} JSON parse failed. Raw:`, rawText.slice(0, 500));
      allWarnings.push({
        chunk: displayIdx,
        reason: `Chunk ${displayIdx} returned malformed JSON — tags set to null.`,
      });
      allTags.push(...chunk.map((q) => ({ id: q.id, topic: null, aiDifficulty: null, aiCognitiveLevel: null })));
      continue;
    }

    const { results, warnings } = validateTagResponse(parsed, chunk, displayIdx);
    allTags.push(...results);
    allWarnings.push(...warnings);
  }

  return { tags: allTags, warnings: allWarnings };
}
