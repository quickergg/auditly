# AI Question Tagging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tag exam questions with topic, difficulty (Easy/Medium/Hard), and cognitive level (Bloom's taxonomy) using Gemini AI — automatically during import and on-demand in the Questions Editor — then surface class-level analytics on the faculty results page.

**Architecture:** Two independent Gemini services share the chunked pattern from `suggestAnswers`: `tagQuestions()` in `gemini-client.ts` + stateless `POST .../tag-questions` route (returns tags, no DB writes) + transactional `POST .../apply-tags` route (editor-only persistence with staleness guard). The import modal persists tags through the existing bulk-save route. Both surfaces use identical color-coded chips.

**Tech Stack:** Next.js 14 App Router, Prisma 5.18 / SQLite, `@google/generative-ai` SDK v0.24.1, Zod, Tailwind CSS, Vitest

---

## File Map

| Action | File |
|---|---|
| Modify | `prisma/schema.prisma` — add `aiDifficulty`, `aiCognitiveLevel` to `Question` |
| Modify | `src/lib/validation/exam.ts` — add enums, update `bulkQuestionsSchema` |
| Modify | `src/app/api/exams/[id]/questions/route.ts` — pass new fields to `createMany` |
| Create test | `src/lib/__tests__/gemini-client-tagging.test.ts` |
| Modify | `src/lib/gemini-client.ts` — add `TagInput`, `TagResult`, `TagWarning`, `TagQuestionsResult`, `buildTagPrompt`, `validateTagResponse`, `tagQuestions` |
| Create | `src/app/api/exams/[id]/tag-questions/route.ts` |
| Create | `src/app/api/exams/[id]/apply-tags/route.ts` |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx` |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx` — pass `id`, `aiDifficulty`, `aiCognitiveLevel` |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` — tag chips + buttons |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` — analytics panels |

---

## Task 1: Schema migration + Zod enums + save route

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `src/lib/validation/exam.ts`
- Modify: `src/app/api/exams/[id]/questions/route.ts`

- [ ] **Step 1: Add fields to schema**

In `prisma/schema.prisma`, find the `Question` model and add two fields after `choicesMeta`:

```prisma
model Question {
  id            String  @id @default(cuid())
  examId        String
  exam          Exam    @relation(fields: [examId], references: [id], onDelete: Cascade)
  number        Int
  prompt        String
  choiceA       String
  choiceB       String
  choiceC       String
  choiceD       String
  choiceE       String
  correctChoice String
  topic         String?
  choicesMeta   String?
  aiDifficulty     String?  // "Easy" | "Medium" | "Hard"
  aiCognitiveLevel String?  // "Remember" | "Understand" | "Apply" | "Analyze" | "Evaluate" | "Create"

  attemptAnswers AttemptAnswer[]

  @@unique([examId, number])
}
```

- [ ] **Step 2: Run migration**

```bash
npx prisma migrate dev --name add_ai_tag_fields
```

Expected output: `✔  Generated Prisma Client` and a new migration file in `prisma/migrations/`.

- [ ] **Step 3: Add Zod enums to `src/lib/validation/exam.ts`**

Replace the entire file with:

```ts
import { z } from "zod";

export const createExamSchema = z.object({
  classId: z.string().cuid(),
  title: z.string().min(1).max(200),
  instructions: z.string().max(2000).optional(),
  passingPercent: z.coerce.number().int().min(1).max(100).optional(),
});

export const updateExamSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  instructions: z.string().max(2000).optional(),
  passingPercent: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),
});

export const choiceEnum = z.enum(["A", "B", "C", "D", "E"]);

export const difficultyEnum = z.enum(["Easy", "Medium", "Hard"]);

export const cognitiveLevelEnum = z.enum([
  "Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create",
]);

export const bulkQuestionsSchema = z.object({
  questions: z.array(z.object({
    number: z.number().int().min(1).max(200),
    prompt: z.string().min(1).max(2000),
    choiceA: z.string().max(500),
    choiceB: z.string().max(500),
    choiceC: z.string().max(500),
    choiceD: z.string().max(500),
    choiceE: z.string().max(500),
    correctChoice: choiceEnum,
    topic: z.string().max(100).optional(),
    choicesMeta: z.string().optional(),
    aiDifficulty: difficultyEnum.optional(),
    aiCognitiveLevel: cognitiveLevelEnum.optional(),
  })).min(1).max(200),
});

export const patchQuestionSchema = z.object({
  prompt: z.string().min(1).max(2000).optional(),
  choiceA: z.string().min(1).max(500).optional(),
  choiceB: z.string().min(1).max(500).optional(),
  choiceC: z.string().min(1).max(500).optional(),
  choiceD: z.string().min(1).max(500).optional(),
  choiceE: z.string().min(1).max(500).optional(),
  correctChoice: choiceEnum.optional(),
  topic: z.string().max(100).nullable().optional(),
});
```

- [ ] **Step 4: Pass new fields to `createMany` in `src/app/api/exams/[id]/questions/route.ts`**

Find the `prisma.question.createMany` call and update its `data` mapping to include the new fields:

```ts
prisma.question.createMany({
  data: parsed.data.questions.map((q) => ({
    examId: exam.id,
    number: q.number,
    prompt: q.prompt,
    choiceA: q.choiceA, choiceB: q.choiceB, choiceC: q.choiceC,
    choiceD: q.choiceD, choiceE: q.choiceE,
    correctChoice: q.correctChoice,
    topic: q.topic ?? null,
    choicesMeta: q.choicesMeta ?? null,
    aiDifficulty: q.aiDifficulty ?? null,
    aiCognitiveLevel: q.aiCognitiveLevel ?? null,
  })),
}),
```

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/validation/exam.ts "src/app/api/exams/[id]/questions/route.ts"
git commit -m "feat(schema): add aiDifficulty and aiCognitiveLevel to Question; update Zod enums"
```

---

## Task 2: Gemini tagging client (TDD)

**Files:**
- Create test: `src/lib/__tests__/gemini-client-tagging.test.ts`
- Modify: `src/lib/gemini-client.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/gemini-client-tagging.test.ts`:

```ts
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
    const result = await tagQuestions([QUESTIONS[0]], 15, 1);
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
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run src/lib/__tests__/gemini-client-tagging.test.ts
```

Expected: all tests fail with "not a function" or import errors.

- [ ] **Step 3: Add types and functions to `src/lib/gemini-client.ts`**

At the top of the file (after existing type definitions), add the new types:

```ts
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
```

Add these constants after `const DEFAULT_TIMEOUT_MS = 60_000;`:

```ts
const DIFFICULTY_VALUES = ["Easy", "Medium", "Hard"] as const;
const COGNITIVE_VALUES = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"] as const;

function findEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== "string") return null;
  const lower = value.trim().toLowerCase();
  return allowed.find((a) => a.toLowerCase() === lower) ?? null;
}
```

Add `buildTagPrompt` after `buildPrompt`:

```ts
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
```

Add `validateTagResponse` after `validateChunkResponse`:

```ts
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
```

Add `tagQuestions` at the end of the file:

```ts
export async function tagQuestions(
  questions: TagInput[],
  chunkSize = CHUNK_SIZE,
  timeoutMs = DEFAULT_TIMEOUT_MS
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
      if (attempt > 0) await new Promise((r) => setTimeout(r, 3000));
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run src/lib/__tests__/gemini-client-tagging.test.ts
```

Expected: all tests pass.

- [ ] **Step 5: Run the full test suite to catch regressions**

```bash
npx vitest run
```

Expected: all existing tests still pass.

- [ ] **Step 6: Commit**

```bash
git add src/lib/__tests__/gemini-client-tagging.test.ts src/lib/gemini-client.ts
git commit -m "feat(ai): add tagQuestions to gemini-client with TDD (buildTagPrompt, validateTagResponse, retry)"
```

---

## Task 3: `POST /api/exams/[id]/tag-questions` route

**Files:**
- Create: `src/app/api/exams/[id]/tag-questions/route.ts`

- [ ] **Step 1: Create the route file**

Create `src/app/api/exams/[id]/tag-questions/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { tagQuestions } from "@/lib/gemini-client";

export const runtime = "nodejs";

const tagRequestSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().min(1),
        prompt: z.string().min(1),
        choices: z.record(z.string()),
      })
    )
    .min(1)
    .max(200),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  if (!process.env.GEMINI_API_KEY) {
    return jsonError("AI tagging is not configured on this server.", 503);
  }

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = tagRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  try {
    const result = await tagQuestions(parsed.data.questions);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[tag-questions] failed:", err);
    return jsonError("AI tagging service unavailable.", 502);
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add "src/app/api/exams/[id]/tag-questions/route.ts"
git commit -m "feat(api): add POST /api/exams/[id]/tag-questions route (stateless, no DB writes)"
```

---

## Task 4: `POST /api/exams/[id]/apply-tags` route

**Files:**
- Create: `src/app/api/exams/[id]/apply-tags/route.ts`

- [ ] **Step 1: Create the route file**

Create `src/app/api/exams/[id]/apply-tags/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { difficultyEnum, cognitiveLevelEnum } from "@/lib/validation/exam";

export const runtime = "nodejs";

const applyTagsSchema = z.object({
  tags: z
    .array(
      z.object({
        id: z.string().min(1),
        topic: z.string().max(100).nullable().optional(),
        aiDifficulty: difficultyEnum.nullable().optional(),
        aiCognitiveLevel: cognitiveLevelEnum.nullable().optional(),
        capturedAt: z.string().datetime(),
      })
    )
    .min(1)
    .max(200),
  retagMode: z.boolean().default(false),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = applyTagsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  const { tags, retagMode } = parsed.data;

  // Fetch current questions for staleness check and ownership rule
  const questions = await prisma.question.findMany({
    where: { examId: exam.id },
    select: { id: true, topic: true, updatedAt: true },
  });
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  const validTags: typeof tags = [];
  const warnings: string[] = [];

  for (const tag of tags) {
    const q = questionMap.get(tag.id);
    if (!q) {
      warnings.push(`Question ${tag.id} no longer exists — skipped.`);
      continue;
    }
    // Staleness guard: advisory only — clock drift may cause false positives
    if (new Date(q.updatedAt) > new Date(tag.capturedAt)) {
      warnings.push(`Question ${tag.id} was modified after tagging — skipped (staleness guard).`);
      continue;
    }
    validTags.push(tag);
  }

  if (validTags.length === 0) {
    return NextResponse.json({ ok: true, updated: 0, warnings });
  }

  try {
    await prisma.$transaction(
      validTags.map((tag) =>
        prisma.question.update({
          where: { id: tag.id },
          data: {
            // topic: faculty-owned — AI fills only when null, unless retagMode
            ...(retagMode || questionMap.get(tag.id)!.topic === null
              ? { topic: tag.topic ?? null }
              : {}),
            aiDifficulty: tag.aiDifficulty ?? null,
            aiCognitiveLevel: tag.aiCognitiveLevel ?? null,
          },
        })
      )
    );
  } catch (err) {
    console.error("[apply-tags] transaction failed:", err);
    return jsonError("Failed to apply tags.", 500);
  }

  return NextResponse.json({ ok: true, updated: validTags.length, warnings });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add "src/app/api/exams/[id]/apply-tags/route.ts"
git commit -m "feat(api): add POST /api/exams/[id]/apply-tags with staleness guard and ownership rules"
```

---

## Task 5: Import modal — tag step

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx`

Context: The modal has two phases ("upload" and "preview"). In the preview phase, a "Generate AI Suggestions" button sits in the header. We add "Generate AI Tags" next to it. Tag chips appear below each preview row's prompt. Tags persist into the bulk-save payload.

- [ ] **Step 1: Add AI tag fields to `PreviewRow` and new types**

Find the `PreviewRow` type definition (around line 27) and add three optional fields:

```ts
type PreviewRow = {
  id: string;
  number: number;
  sourceLabel: string;
  prompt: string;
  choices: { key: string; text: string }[];
  correctChoice: string | null;
  suggestedChoice?: string;
  previousCorrectChoice?: string | null;
  // AI tag fields — ephemeral, never sent directly to DB
  aiTopic?: string | null;
  aiDifficulty?: string | null;
  aiCognitiveLevel?: string | null;
};
```

Add after the `SuggestResponse` type:

```ts
type TagWarning = {
  id?: string;
  chunk: number;
  reason: string;
};

type TagResponse = {
  tags: { id: string; topic: string | null; aiDifficulty: string | null; aiCognitiveLevel: string | null }[];
  warnings: TagWarning[];
};
```

- [ ] **Step 2: Add `tagState` and `tagWarnings` state**

Find the block of `useState` declarations (around line 149) and add after `suggestWarnings`:

```ts
const [tagState, setTagState] = useState<"idle" | "loading" | "done" | "error">("idle");
const [tagWarnings, setTagWarnings] = useState<TagWarning[]>([]);
```

- [ ] **Step 3: Add `handleTag` function**

Add after the `handleSuggest` function (around line 281):

```ts
async function handleTag() {
  setTagState("loading");
  setTagWarnings([]);
  // Clear existing ephemeral tag fields on all rows before re-tagging
  setPreviewRows((rs) =>
    rs.map((r) => ({ ...r, aiTopic: undefined, aiDifficulty: undefined, aiCognitiveLevel: undefined }))
  );
  const questions = previewRows.map((r) => ({
    id: r.id,
    prompt: r.prompt,
    choices: Object.fromEntries(r.choices.map((c) => [c.key, c.text])),
  }));
  try {
    const res = await fetch(`/api/exams/${examId}/tag-questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setTagState("error");
      setTagWarnings([{ chunk: 0, reason: d.error ?? "AI tagging request failed." }]);
      return;
    }
    const data: TagResponse = await res.json();
    setPreviewRows((rs) =>
      rs.map((r) => {
        const match = data.tags.find((t) => t.id === r.id);
        if (!match) return r;
        return {
          ...r,
          aiTopic: match.topic,
          aiDifficulty: match.aiDifficulty,
          aiCognitiveLevel: match.aiCognitiveLevel,
        };
      })
    );
    setTagWarnings(data.warnings);
    setTagState("done");
  } catch {
    setTagState("error");
    setTagWarnings([{ chunk: 0, reason: "Network error. Please check your connection and try again." }]);
  }
}
```

- [ ] **Step 4: Update `previewRowToSavePayload` to include topic and AI fields**

Find `previewRowToSavePayload` (around line 89) and update its return value:

```ts
function previewRowToSavePayload(row: PreviewRow, number: number) {
  const choiceMap: Record<string, string> = {};
  row.choices.forEach(({ key, text }) => { choiceMap[key.toUpperCase()] = text; });

  const correctChoice = (row.correctChoice ?? row.choices[0]?.key ?? "A").toUpperCase();

  // topic: use aiTopic if no faculty-entered topic (ownership rule)
  const topic = row.aiTopic ?? undefined;

  return {
    number,
    prompt: row.prompt,
    choiceA: choiceMap["A"] ?? "",
    choiceB: choiceMap["B"] ?? "",
    choiceC: choiceMap["C"] ?? "",
    choiceD: choiceMap["D"] ?? "",
    choiceE: choiceMap["E"] ?? "",
    correctChoice,
    choicesMeta: JSON.stringify({ choices: choiceMap }),
    topic,
    aiDifficulty: row.aiDifficulty ?? undefined,
    aiCognitiveLevel: row.aiCognitiveLevel ?? undefined,
  };
}
```

- [ ] **Step 5: Add "Generate AI Tags" button to the modal header**

Find the header button area (around line 404) where `handleSuggest` button lives. Add the tag button immediately after the suggest button (before the close button):

```tsx
{phase === "preview" && (
  <button
    type="button"
    onClick={handleTag}
    disabled={tagState === "loading" || saving}
    className="inline-flex items-center gap-1.5 text-xs font-medium border border-teal-200 bg-teal-50 text-teal-700 px-3 py-1.5 rounded-lg hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
  >
    {tagState === "loading" ? (
      <>
        <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
        </svg>
        Tagging…
      </>
    ) : (
      <>
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
        </svg>
        {tagState === "done" ? "Regenerate AI Tags" : "Generate AI Tags"}
      </>
    )}
  </button>
)}
```

- [ ] **Step 6: Add tag chip components and re-import notice**

Add these helper functions near the top of the file (below `previewRowToSavePayload`):

```ts
const DIFFICULTY_CHIP: Record<string, string> = {
  Easy: "bg-emerald-100 text-emerald-700",
  Medium: "bg-amber-100 text-amber-700",
  Hard: "bg-red-100 text-red-700",
};

const COGNITIVE_CHIP: Record<string, string> = {
  Remember: "bg-slate-100 text-slate-600",
  Understand: "bg-blue-100 text-blue-700",
  Apply: "bg-indigo-100 text-indigo-700",
  Analyze: "bg-purple-100 text-purple-700",
  Evaluate: "bg-orange-100 text-orange-700",
  Create: "bg-red-100 text-red-700",
};
```

Add the tag warnings banner and passive re-import notice in the preview section (just after the existing `infoWarnings` banner block):

```tsx
{/* Re-import notice */}
{tagState === "idle" && (
  <p className="text-xs text-amber-600">
    Re-importing will reset AI tags from the previous import. Run "Generate AI Tags" to regenerate them.
  </p>
)}

{/* Tag warnings banner */}
{tagWarnings.length > 0 && (
  <div className={`rounded-lg border px-4 py-3 text-xs ${tagState === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
    <p className="font-medium mb-1">
      {tagState === "error" ? "AI tagging failed." : `AI tagging — ${tagWarnings.length} issue(s) encountered.`}
    </p>
    <ul className="space-y-0.5">
      {tagWarnings.map((w, i) => <li key={i}>{w.reason}</li>)}
    </ul>
  </div>
)}
```

- [ ] **Step 7: Add tag chips to preview rows**

In the preview row rendering (the area where each row's prompt and choices are displayed), find the prompt display element and add chips below it. This will be inside the `.map((r, i) => ...)` that renders each `PreviewRow`. After the prompt input/display element, add:

```tsx
{/* AI tag chips — read-only, shown after tagging */}
{(r.aiTopic || r.aiDifficulty || r.aiCognitiveLevel) && (
  <div className="flex flex-wrap items-center gap-1 mt-1">
    {r.aiTopic && (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
        {r.aiTopic}
      </span>
    )}
    {r.aiDifficulty && (
      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${DIFFICULTY_CHIP[r.aiDifficulty] ?? "bg-slate-100 text-slate-600"}`}>
        {r.aiDifficulty}
      </span>
    )}
    {r.aiCognitiveLevel && (
      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${COGNITIVE_CHIP[r.aiCognitiveLevel] ?? "bg-slate-100 text-slate-600"}`}>
        {r.aiCognitiveLevel}
      </span>
    )}
  </div>
)}
```

- [ ] **Step 8: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 9: Manual smoke test**

Start the dev server (`npm run dev`), navigate to any exam in DRAFT status, open "Import from File", upload a CSV, then click "Generate AI Tags". Verify:
- Button shows spinner while loading
- After completion, each question row shows topic/difficulty/cognitive chips
- Button label changes to "Regenerate AI Tags"
- Clicking "Save All Questions" succeeds (check network tab for 200 response)

- [ ] **Step 10: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx"
git commit -m "feat(ui): add Generate AI Tags step to import modal with tag chips and save payload"
```

---

## Task 6: Questions Editor — tag chips and tag buttons

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx`
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

- [ ] **Step 1: Update the questions page to pass `id`, `aiDifficulty`, `aiCognitiveLevel`**

In `src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx`, update the `initial` mapping:

```ts
initial={exam.questions.map((q) => ({
  id: q.id,
  number: q.number,
  prompt: q.prompt,
  choiceA: q.choiceA, choiceB: q.choiceB, choiceC: q.choiceC,
  choiceD: q.choiceD, choiceE: q.choiceE,
  correctChoice: q.correctChoice as Choice,
  topic: q.topic ?? "",
  aiDifficulty: q.aiDifficulty ?? undefined,
  aiCognitiveLevel: q.aiCognitiveLevel ?? undefined,
  choicesMeta: q.choicesMeta ?? undefined,
}))}
```

- [ ] **Step 2: Update the `Q` type and `blankQuestion` in `QuestionsEditor.tsx`**

Find the `Q` type (around line 13) and add new fields:

```ts
type Q = {
  id?: string;           // DB question ID — present for saved questions, absent for blanks
  number: number;
  prompt: string;
  choiceA: string;
  choiceB: string;
  choiceC: string;
  choiceD: string;
  choiceE: string;
  correctChoice: Choice;
  topic: string;
  choicesMeta?: string;
  aiDifficulty?: string;
  aiCognitiveLevel?: string;
};
```

`blankQuestion` stays unchanged (no `id` for new questions — correct).

- [ ] **Step 3: Add chip color maps and chip constants**

Add after the `CHOICES` constant (around line 11):

```ts
const DIFFICULTY_CHIP: Record<string, string> = {
  Easy: "bg-emerald-100 text-emerald-700",
  Medium: "bg-amber-100 text-amber-700",
  Hard: "bg-red-100 text-red-700",
};

const COGNITIVE_CHIP: Record<string, string> = {
  Remember: "bg-slate-100 text-slate-600",
  Understand: "bg-blue-100 text-blue-700",
  Apply: "bg-indigo-100 text-indigo-700",
  Analyze: "bg-purple-100 text-purple-700",
  Evaluate: "bg-orange-100 text-orange-700",
  Create: "bg-red-100 text-red-700",
};
```

- [ ] **Step 4: Add editor tag state**

Find the `useState` block (around line 140) and add after `pending`:

```ts
const [editorTagState, setEditorTagState] = useState<"idle" | "loading" | "done" | "error">("idle");
const [editorTagWarnings, setEditorTagWarnings] = useState<string[]>([]);
const [retagMode, setRetagMode] = useState(false);
```

- [ ] **Step 5: Add `handleEditorTag` function**

Add after the `save` function (around line 240):

```ts
async function handleEditorTag() {
  setEditorTagState("loading");
  setEditorTagWarnings([]);

  // Only send questions that have a DB id
  const toTag = retagMode
    ? rows.filter((r) => r.id)
    : rows.filter((r) => r.id && (!r.topic || !r.aiDifficulty || !r.aiCognitiveLevel));

  if (toTag.length === 0) {
    setEditorTagState("done");
    setRetagMode(true);
    return;
  }

  const questionsPayload = toTag.map((r) => ({
    id: r.id!,
    prompt: r.prompt,
    choices: Object.fromEntries(
      (["A", "B", "C", "D", "E"] as const)
        .filter((c) => r[`choice${c}` as `choice${Choice}`].trim())
        .map((c) => [c, r[`choice${c}` as `choice${Choice}`]])
    ),
  }));

  try {
    const tagRes = await fetch(`/api/exams/${examId}/tag-questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions: questionsPayload }),
    });
    if (!tagRes.ok) {
      const d = await tagRes.json().catch(() => ({}));
      setEditorTagState("error");
      setEditorTagWarnings([d.error ?? "AI tagging request failed."]);
      return;
    }
    const tagData: {
      tags: { id: string; topic: string | null; aiDifficulty: string | null; aiCognitiveLevel: string | null }[];
      warnings: { chunk: number; reason: string }[];
    } = await tagRes.json();

    const capturedAt = new Date().toISOString();

    const applyRes = await fetch(`/api/exams/${examId}/apply-tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tags: tagData.tags.map((t) => ({ ...t, capturedAt })),
        retagMode,
      }),
    });
    if (!applyRes.ok) {
      const d = await applyRes.json().catch(() => ({}));
      setEditorTagState("error");
      setEditorTagWarnings([d.error ?? "Failed to save AI tags."]);
      return;
    }
    const applyData: { updated: number; warnings: string[] } = await applyRes.json();

    // Update local rows state so UI reflects new tags without waiting for router.refresh()
    const tagMap = new Map(tagData.tags.map((t) => [t.id, t]));
    setRows((rs) =>
      rs.map((r) => {
        if (!r.id) return r;
        const tag = tagMap.get(r.id);
        if (!tag) return r;
        return {
          ...r,
          topic: (retagMode || !r.topic) && tag.topic ? tag.topic : r.topic,
          aiDifficulty: tag.aiDifficulty ?? r.aiDifficulty,
          aiCognitiveLevel: tag.aiCognitiveLevel ?? r.aiCognitiveLevel,
        };
      })
    );

    const allWarnings = [
      ...tagData.warnings.map((w) => w.reason),
      ...applyData.warnings,
    ];
    setEditorTagWarnings(allWarnings);
    setEditorTagState("done");
    setRetagMode(true);
    router.refresh();
  } catch {
    setEditorTagState("error");
    setEditorTagWarnings(["Network error. Please check your connection and try again."]);
  }
}
```

- [ ] **Step 6: Add "Generate AI Tags" button to the toolbar**

Find the toolbar button group (around line 288) where "Import from File" and "Save all questions" buttons live. Add the tag button before "Import from File":

```tsx
<button
  type="button"
  onClick={handleEditorTag}
  disabled={editorTagState === "loading" || pending}
  className="inline-flex items-center gap-1.5 text-sm font-medium border border-teal-200 bg-teal-50 text-teal-700 px-3 py-1.5 rounded-lg hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors"
>
  {editorTagState === "loading" ? (
    <>
      <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
      </svg>
      Tagging…
    </>
  ) : (
    <>
      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
      </svg>
      {retagMode ? "Regenerate AI Tags" : "Generate AI Tags"}
    </>
  )}
</button>
```

Add the editor tag warnings banner after the existing `{error && ...}` banner:

```tsx
{editorTagWarnings.length > 0 && (
  <div className={`text-sm rounded-lg px-4 py-3 border ${editorTagState === "error" ? "bg-red-50 border-red-200 text-red-700" : "bg-amber-50 border-amber-200 text-amber-700"}`}>
    <p className="font-medium mb-1">
      {editorTagState === "error" ? "AI tagging failed." : `AI tagging — ${editorTagWarnings.length} issue(s).`}
    </p>
    <ul className="text-xs space-y-0.5">
      {editorTagWarnings.map((w, i) => <li key={i}>{w}</li>)}
    </ul>
  </div>
)}
```

- [ ] **Step 7: Add AI tag chips to question rows**

In the question table row, find the prompt `<td>` (around line 443):

```tsx
{/* Question prompt */}
<td className="p-0 min-w-0">
  <input
    type="text"
    value={q.prompt}
    disabled={readOnly}
    onChange={(e) => update(globalIdx, { prompt: e.target.value })}
    onClick={(e) => e.stopPropagation()}
    placeholder="Question prompt…"
    className="flex-1 min-w-0 w-full text-sm bg-transparent border-none outline-none focus:ring-0 p-0 placeholder:text-slate-300 text-slate-800 disabled:text-slate-700 cursor-text"
  />
  {/* AI tag chips — read-only, informational only */}
  {(q.aiDifficulty || q.aiCognitiveLevel) && (
    <div className="flex flex-wrap items-center gap-1 mt-0.5">
      {q.aiDifficulty && (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${DIFFICULTY_CHIP[q.aiDifficulty] ?? "bg-slate-100 text-slate-600"}`}>
          {q.aiDifficulty}
        </span>
      )}
      {q.aiCognitiveLevel && (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${COGNITIVE_CHIP[q.aiCognitiveLevel] ?? "bg-slate-100 text-slate-600"}`}>
          {q.aiCognitiveLevel}
        </span>
      )}
    </div>
  )}
</td>
```

- [ ] **Step 8: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 9: Manual smoke test**

With the dev server running, navigate to Questions for a DRAFT exam that has saved questions. Click "Generate AI Tags". Verify:
- Button shows "Tagging…" spinner
- After success, AI chips appear below question prompts
- Button label changes to "Regenerate AI Tags"
- Tags persist after page reload

- [ ] **Step 10: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx" "src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx"
git commit -m "feat(ui): add Generate AI Tags button and chip strip to QuestionsEditor"
```

---

## Task 7: Faculty results analytics panels

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

Context: The results page already fetches `answers: { include: { question: true } }`. `question.aiDifficulty` and `question.aiCognitiveLevel` are now available in that data with no query changes.

- [ ] **Step 1: Add helper types and stat builder functions**

At the top of `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`, add after the `BUCKETS` constant:

```ts
const DIFFICULTY_ORDER = ["Easy", "Medium", "Hard"] as const;
const COGNITIVE_ORDER = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"] as const;

type DimStat = { level: string; correct: number; total: number; rate: number };
type DimResult = { stats: DimStat[]; taggedQuestions: number; totalQuestions: number };

type AnswerWithQuestion = {
  isCorrect: boolean;
  questionId: string;
  question: { aiDifficulty: string | null; aiCognitiveLevel: string | null } | null;
};

function buildDimStats(
  answers: AnswerWithQuestion[],
  getLevel: (q: AnswerWithQuestion["question"]) => string | null | undefined,
  order: readonly string[]
): DimResult {
  const uniqueQIds = new Set(answers.map((a) => a.questionId));
  const totalQuestions = uniqueQIds.size;

  const taggedIds = new Set(
    answers.filter((a) => getLevel(a.question)).map((a) => a.questionId)
  );
  const taggedQuestions = taggedIds.size;

  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const level = getLevel(a.question);
    if (!level) continue;
    const cur = map.get(level) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(level, cur);
  }

  const stats: DimStat[] = order
    .filter((l) => map.has(l))
    .map((level) => {
      const { correct, total } = map.get(level)!;
      return { level, correct, total, rate: total > 0 ? (correct / total) * 100 : 0 };
    });

  return { stats, taggedQuestions, totalQuestions };
}
```

- [ ] **Step 2: Compute analytics in the component**

Inside `ResultsPage`, add these computations after the existing `topicBreakdown` block (around line 76):

```ts
// Flatten all answers from submitted attempts for analytics
const allAnswers = submitted.flatMap((a) =>
  a.answers.map((ans) => ({
    isCorrect: ans.isCorrect,
    questionId: ans.questionId,
    question: ans.question
      ? { aiDifficulty: ans.question.aiDifficulty ?? null, aiCognitiveLevel: ans.question.aiCognitiveLevel ?? null }
      : null,
  }))
);

const difficultyResult = buildDimStats(
  allAnswers,
  (q) => q?.aiDifficulty,
  DIFFICULTY_ORDER
);
const cognitiveResult = buildDimStats(
  allAnswers,
  (q) => q?.aiCognitiveLevel,
  COGNITIVE_ORDER
);

const showDifficulty = total > 0 && difficultyResult.taggedQuestions >= 2;
const showCognitive = total > 0 && cognitiveResult.taggedQuestions >= 2;

const DIFFICULTY_COLOR: Record<string, string> = {
  Easy: "bg-emerald-500",
  Medium: "bg-amber-400",
  Hard: "bg-red-400",
};
const DIFFICULTY_TEXT: Record<string, string> = {
  Easy: "text-emerald-600",
  Medium: "text-amber-600",
  Hard: "text-red-500",
};
const COGNITIVE_COLOR: Record<string, string> = {
  Remember: "bg-slate-400",
  Understand: "bg-blue-400",
  Apply: "bg-indigo-500",
  Analyze: "bg-purple-500",
  Evaluate: "bg-orange-400",
  Create: "bg-red-400",
};
const COGNITIVE_TEXT: Record<string, string> = {
  Remember: "text-slate-600",
  Understand: "text-blue-700",
  Apply: "text-indigo-700",
  Analyze: "text-purple-700",
  Evaluate: "text-orange-700",
  Create: "text-red-600",
};
```

- [ ] **Step 3: Add the two analytics panels to the JSX**

In the JSX, add these two panels after the existing Topic Breakdown `</Card>` closing tag:

```tsx
{/* Difficulty Breakdown */}
{showDifficulty && (
  <Card>
    <CardHeader>
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Difficulty Breakdown</h2>
          <p className="text-xs text-slate-400 italic">AI-derived analytics</p>
        </div>
        <p className="text-xs text-slate-400 tabular-nums">
          {difficultyResult.taggedQuestions} of {difficultyResult.totalQuestions} questions tagged
        </p>
      </div>
      {difficultyResult.taggedQuestions < difficultyResult.totalQuestions && (
        <p className="text-xs text-amber-600 mt-1">
          ⚠ {difficultyResult.totalQuestions - difficultyResult.taggedQuestions} questions missing difficulty tags — run "Generate AI Tags" in the Questions Editor to improve coverage.
        </p>
      )}
    </CardHeader>
    <CardBody>
      <div className="space-y-3">
        {difficultyResult.stats.map(({ level, correct, total: t, rate }, index) => (
          <div key={level}>
            <div className="flex justify-between text-sm mb-1">
              <span className="font-medium text-slate-700 dark:text-zinc-200">{level}</span>
              <span className="text-slate-400 tabular-nums">
                {correct}/{t} <span className="text-slate-300">·</span>{" "}
                <span className={DIFFICULTY_TEXT[level]}>{rate.toFixed(0)}%</span>
              </span>
            </div>
            <AnimatedBar
              percent={rate}
              colorClass={DIFFICULTY_COLOR[level] ?? "bg-slate-400"}
              height="h-1.5"
              delay={200 + index * 60}
            />
            {t < 3 && (
              <p className="text-[10px] text-slate-400 mt-0.5">⚠ small sample ({t} question{t !== 1 ? "s" : ""})</p>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-400 mt-3 italic">
        Stats reflect performance on tagged questions only — not exam-wide averages.
      </p>
    </CardBody>
  </Card>
)}

{/* Cognitive Level Breakdown */}
{showCognitive && (
  <Card>
    <CardHeader>
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Cognitive Level Breakdown</h2>
          <p className="text-xs text-slate-400 italic">AI-derived analytics · Bloom{"'"}s Taxonomy</p>
        </div>
        <p className="text-xs text-slate-400 tabular-nums">
          {cognitiveResult.taggedQuestions} of {cognitiveResult.totalQuestions} questions tagged
        </p>
      </div>
      {cognitiveResult.taggedQuestions < cognitiveResult.totalQuestions && (
        <p className="text-xs text-amber-600 mt-1">
          ⚠ {cognitiveResult.totalQuestions - cognitiveResult.taggedQuestions} questions missing cognitive level tags — run "Generate AI Tags" in the Questions Editor to improve coverage.
        </p>
      )}
    </CardHeader>
    <CardBody>
      <div className="space-y-3">
        {cognitiveResult.stats.map(({ level, correct, total: t, rate }, index) => (
          <div key={level}>
            <div className="flex justify-between text-sm mb-1">
              <span className="font-medium text-slate-700 dark:text-zinc-200">{level}</span>
              <span className="text-slate-400 tabular-nums">
                {correct}/{t} <span className="text-slate-300">·</span>{" "}
                <span className={COGNITIVE_TEXT[level]}>{rate.toFixed(0)}%</span>
              </span>
            </div>
            <AnimatedBar
              percent={rate}
              colorClass={COGNITIVE_COLOR[level] ?? "bg-slate-400"}
              height="h-1.5"
              delay={200 + index * 60}
            />
            {t < 3 && (
              <p className="text-[10px] text-slate-400 mt-0.5">⚠ small sample ({t} question{t !== 1 ? "s" : ""})</p>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-400 mt-3 italic">
        Stats reflect performance on tagged questions only — not exam-wide averages.
      </p>
    </CardBody>
  </Card>
)}
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors. If you see type errors on `ans.question.aiDifficulty`, the Prisma client needs regenerating: run `npx prisma generate` and retry.

- [ ] **Step 5: Verify tests still pass**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 6: Manual smoke test**

Navigate to the results page for an exam that has submissions and has questions with AI tags. Verify:
- Difficulty Breakdown panel appears only if ≥ 2 questions are tagged
- Cognitive Level Breakdown panel appears only if ≥ 2 questions are tagged
- Coverage line shows correct counts
- Unmapped notice appears when not all questions are tagged
- Small sample warning appears for levels with < 3 questions
- Both panels are hidden when `total === 0`

- [ ] **Step 7: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/results/page.tsx"
git commit -m "feat(ui): add difficulty and cognitive level analytics panels to faculty results page"
```
