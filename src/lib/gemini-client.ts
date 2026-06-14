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

export const CHUNK_SIZE = 15;
const DEFAULT_TIMEOUT_MS = 15_000;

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

// ── Main export ───────────────────────────────────────────────────────────────

export async function suggestAnswers(
  questions: QuestionInput[],
  chunkSize = CHUNK_SIZE,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<SuggestAnswersResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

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
