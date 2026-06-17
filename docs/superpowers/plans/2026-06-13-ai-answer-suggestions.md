# AI Answer Suggestions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional "Generate AI Suggestions" button to the import preview modal that calls Gemini to suggest correct answers per question, with per-row Accept/Reject/Undo controls and a bulk Accept All action.

**Architecture:** A new `POST /api/exams/[id]/suggest-answers` route authenticates the request, deduplicates input IDs, and delegates to `src/lib/gemini-client.ts` which splits questions into chunks of 15 and calls Gemini 1.5 Flash sequentially. Results flow back to `ImportQuestionsModal` where they live as ephemeral client-only state (`suggestedChoice`, `suggestionStatus`) — nothing AI-related is ever written to the database.

**Tech Stack:** `@google/generative-ai` SDK, Gemini 1.5 Flash (free tier), Next.js App Router API routes, Vitest, React state machine for suggestion lifecycle

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `src/lib/gemini-client.ts` | Create | Chunked Gemini calls, JSON validation, timeout handling |
| `src/lib/__tests__/gemini-client.test.ts` | Create | Unit tests for pure functions + mocked SDK calls |
| `src/app/api/exams/[id]/suggest-answers/route.ts` | Create | Auth, dedup, orchestration, error handling |
| `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx` | Modify | Suggestion state machine, badges, bulk actions |
| `.env` | Modify | Add `GEMINI_API_KEY` placeholder |
| `next.config.mjs` | Modify | Add `@google/generative-ai` to external packages |

---

## Task 1: Install SDK and configure environment

**Files:**
- Modify: `package.json` (via npm)
- Modify: `.env`
- Modify: `next.config.mjs`

- [ ] **Step 1: Install the Google AI SDK**

```bash
cd K:\Capstone-Project\auditly-project
npm install @google/generative-ai
```

Expected: `added N packages` with no errors.

- [ ] **Step 2: Add API key placeholder to `.env`**

Open `.env` and add this line at the end:

```
GEMINI_API_KEY=your-gemini-api-key-here
```

To get a free key: visit https://aistudio.google.com/app/apikey → "Create API key" → copy it and replace the placeholder.

- [ ] **Step 3: Add `@google/generative-ai` to Next.js external packages**

Open `next.config.mjs`. Current content:

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["pdf-parse"],
  },
};
export default nextConfig;
```

Change to:

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["pdf-parse", "@google/generative-ai"],
  },
};
export default nextConfig;
```

- [ ] **Step 4: Verify the SDK imports without error**

```bash
node -e "const { GoogleGenerativeAI } = require('@google/generative-ai'); console.log('OK', typeof GoogleGenerativeAI)"
```

Expected: `OK function`

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json next.config.mjs
git commit -m "chore: install @google/generative-ai, add GEMINI_API_KEY env, update next config"
```

---

## Task 2: gemini-client.ts (TDD)

**Files:**
- Create: `src/lib/gemini-client.ts`
- Create: `src/lib/__tests__/gemini-client.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/gemini-client.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/__tests__/gemini-client.test.ts
```

Expected: multiple failures — `buildPrompt`, `validateChunkResponse`, `suggestAnswers` not yet defined.

- [ ] **Step 3: Create `src/lib/gemini-client.ts`**

```ts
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
  const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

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
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("timeout")),
          timeoutMs
        )
      );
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
    }

    let parsed: unknown;
    try {
      // Strip markdown code fences Gemini sometimes adds despite instructions
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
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
```

- [ ] **Step 4: Run tests and confirm they pass**

```bash
npx vitest run src/lib/__tests__/gemini-client.test.ts
```

Expected: all tests pass. The `suggestAnswers` mock tests use `vi.doMock` + dynamic import, so they test the module in isolation.

- [ ] **Step 5: Run the full test suite to confirm no regressions**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/lib/gemini-client.ts src/lib/__tests__/gemini-client.test.ts
git commit -m "feat(ai): add gemini-client with chunked suggestAnswers and validation"
```

---

## Task 3: suggest-answers API route

**Files:**
- Create: `src/app/api/exams/[id]/suggest-answers/route.ts`

- [ ] **Step 1: Create the route file**

Create `src/app/api/exams/[id]/suggest-answers/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { suggestAnswers, type QuestionInput, type ChunkWarning } from "@/lib/gemini-client";

export const runtime = "nodejs";

const questionSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  choices: z.record(z.string(), z.string()).refine(
    (c) => Object.keys(c).length >= 2,
    { message: "Each question must have at least 2 choices." }
  ),
});

const bodySchema = z.object({
  questions: z.array(questionSchema).min(1).max(200),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // ── API key guard ─────────────────────────────────────────────────────────
  if (!process.env.GEMINI_API_KEY) {
    return jsonError("AI suggestions are not configured on this server.", 503);
  }

  // ── Exam ownership ────────────────────────────────────────────────────────
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  // ── Parse body ────────────────────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid request body.";
    return jsonError(msg, 400);
  }

  // ── Deduplicate IDs (last-write-wins) ─────────────────────────────────────
  const dedupWarnings: ChunkWarning[] = [];
  const seen = new Set<string>();
  const questions: QuestionInput[] = [];

  for (const q of parsed.data.questions) {
    if (seen.has(q.id)) {
      dedupWarnings.push({
        id: q.id,
        chunk: 0,
        reason: `Duplicate row id "${q.id}" — earlier entry replaced.`,
      });
      const idx = questions.findIndex((x) => x.id === q.id);
      if (idx !== -1) questions.splice(idx, 1);
    }
    seen.add(q.id);
    questions.push(q);
  }

  // ── Call Gemini ───────────────────────────────────────────────────────────
  try {
    const result = await suggestAnswers(questions);
    return NextResponse.json({
      suggestions: result.suggestions,
      warnings: [...dedupWarnings, ...result.warnings],
    });
  } catch (err) {
    console.error("[suggest-answers] unexpected error:", err);
    return jsonError("AI suggestion service failed. Please try again.", 502);
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no new errors (one pre-existing error in `OmrUploadModal.tsx` is acceptable).

- [ ] **Step 3: Run full test suite**

```bash
npx vitest run
```

Expected: all tests still pass.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/exams/[id]/suggest-answers/route.ts
git commit -m "feat(api): add suggest-answers route with auth, dedup, and Gemini orchestration"
```

---

## Task 4: ImportQuestionsModal — AI suggestion UI

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx`

Read the file before editing. The changes are:
1. Extend `PreviewRow` type with two new optional fields
2. Add three new state variables
3. Add four new handler functions (`handleSuggest`, `acceptSuggestion`, `rejectSuggestion`, `undoSuggestion`, `acceptAllSuggestions`)
4. Add "Generate AI Suggestions" button to Phase 2 header
5. Add per-row suggestion badge to the preview rows render
6. Add "Accept All Suggestions" + chunk failure warning banner to the footer

- [ ] **Step 1: Add new types at the top of the file**

In `ImportQuestionsModal.tsx`, find the `type PreviewRow = {` block and extend it:

```ts
// Row in the editable preview
type PreviewRow = {
  id: string;
  number: number;
  sourceLabel: string;
  prompt: string;
  choices: { key: string; text: string }[];
  correctChoice: string | null;
  suggestedChoice?: string;            // AI recommendation — ephemeral, never sent to DB
  previousCorrectChoice?: string | null; // snapshot before Accept, restored on Undo
};
```

Also add a new type for suggestion state and API response near the other types at the top:

```ts
type SuggestionStatus = "suggested" | "accepted" | "rejected";

type SuggestWarning = {
  id?: string;
  chunk: number;
  reason: string;
};

type SuggestResponse = {
  suggestions: { id: string; suggestedChoice: string | null }[];
  warnings: SuggestWarning[];
};
```

- [ ] **Step 2: Add new state variables inside the component**

Find the `const [showInfoWarnings, setShowInfoWarnings] = useState(false);` line and add these three lines immediately after it:

```ts
const [suggestionStatus, setSuggestionStatus] = useState<Record<string, SuggestionStatus>>({});
const [suggestState, setSuggestState] = useState<"idle" | "loading" | "done" | "error">("idle");
const [suggestWarnings, setSuggestWarnings] = useState<SuggestWarning[]>([]);
```

- [ ] **Step 3: Add suggestion handler functions**

Find the `// ── Commit ─────────────────────────────────────────────────────────────────` comment and add these functions immediately before it:

```ts
// ── AI suggestions ─────────────────────────────────────────────────────────

async function handleSuggest() {
  setSuggestState("loading");
  setSuggestWarnings([]);
  try {
    const questions = previewRows.map((r) => ({
      id: r.id,
      prompt: r.prompt,
      choices: Object.fromEntries(r.choices.map((c) => [c.key, c.text])),
    }));
    const res = await fetch(`/api/exams/${examId}/suggest-answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setSuggestState("error");
      setSuggestWarnings([{ chunk: 0, reason: d.error ?? "AI suggestion request failed." }]);
      return;
    }
    const data: SuggestResponse = await res.json();
    // Apply suggestions to preview rows
    setPreviewRows((rs) =>
      rs.map((r) => {
        const match = data.suggestions.find((s) => s.id === r.id);
        if (!match || match.suggestedChoice === null) return r;
        return { ...r, suggestedChoice: match.suggestedChoice };
      })
    );
    // Mark rows with a valid suggestion as "suggested"
    setSuggestionStatus((prev) => {
      const next = { ...prev };
      for (const s of data.suggestions) {
        if (s.suggestedChoice !== null) next[s.id] = "suggested";
      }
      return next;
    });
    setSuggestWarnings(data.warnings);
    setSuggestState("done");
  } catch {
    setSuggestState("error");
    setSuggestWarnings([{ chunk: 0, reason: "Network error. Please check your connection and try again." }]);
  }
}

function acceptSuggestion(id: string) {
  setPreviewRows((rs) =>
    rs.map((r) => {
      if (r.id !== id || !r.suggestedChoice) return r;
      return {
        ...r,
        previousCorrectChoice: r.correctChoice,
        correctChoice: r.suggestedChoice,
      };
    })
  );
  setSuggestionStatus((prev) => ({ ...prev, [id]: "accepted" }));
}

function rejectSuggestion(id: string) {
  setSuggestionStatus((prev) => ({ ...prev, [id]: "rejected" }));
}

function undoSuggestion(id: string) {
  setPreviewRows((rs) =>
    rs.map((r) => {
      if (r.id !== id) return r;
      // If we're undoing an accept, restore the previous correctChoice
      if (suggestionStatus[id] === "accepted") {
        return {
          ...r,
          correctChoice: r.previousCorrectChoice ?? null,
          previousCorrectChoice: undefined,
        };
      }
      return r;
    })
  );
  setSuggestionStatus((prev) => ({ ...prev, [id]: "suggested" }));
}

function acceptAllSuggestions() {
  setPreviewRows((rs) =>
    rs.map((r) => {
      // Skip rows with no suggestion, already accepted, or rejected
      if (!r.suggestedChoice || suggestionStatus[r.id] !== "suggested") return r;
      return {
        ...r,
        previousCorrectChoice: r.correctChoice,
        correctChoice: r.suggestedChoice,
      };
    })
  );
  setSuggestionStatus((prev) => {
    const next = { ...prev };
    for (const [id, status] of Object.entries(next)) {
      if (status === "suggested") next[id] = "accepted";
    }
    return next;
  });
}
```

- [ ] **Step 4: Add "Generate AI Suggestions" button to the Phase 2 header**

Find the header `<p>` tag that shows `${previewRows.length} question(s) extracted` and replace the entire header `<div>` block with:

```tsx
<div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700 shrink-0">
  <div>
    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Import Questions</h3>
    <p className="text-xs text-slate-400 mt-0.5">
      {phase === "upload" ? "Upload a PDF or CSV file to extract questions" : `${previewRows.length} question(s) extracted`}
    </p>
  </div>
  <div className="flex items-center gap-2">
    {phase === "preview" && (
      <button
        type="button"
        onClick={handleSuggest}
        disabled={suggestState === "loading"}
        className="inline-flex items-center gap-1.5 text-xs font-medium border border-violet-200 bg-violet-50 text-violet-700 px-3 py-1.5 rounded-lg hover:bg-violet-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {suggestState === "loading" ? (
          <>
            <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            Generating…
          </>
        ) : (
          <>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
            </svg>
            Generate AI Suggestions
          </>
        )}
      </button>
    )}
    <button
      type="button"
      onClick={onClose}
      className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
      aria-label="Close"
    >
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
</div>
```

- [ ] **Step 5: Add per-row suggestion badge**

Inside the preview rows render, find the comment `{hasBlockingIssue && (` section at the bottom of each preview row. Add the suggestion badge immediately **before** that blocking issue paragraph. The badge goes inside the row `<div>`, after the choices list and `+ Add choice` button:

```tsx
{/* AI suggestion badge */}
{suggestionStatus[row.id] === "suggested" && row.suggestedChoice && (
  <div className="flex items-center gap-2 pl-5 pt-1">
    <span className="text-xs text-violet-600">
      💡 AI suggests: <span className="font-semibold">[{row.suggestedChoice}]</span>
    </span>
    <button
      type="button"
      onClick={() => acceptSuggestion(row.id)}
      className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 hover:bg-green-200 transition-colors"
    >
      Accept
    </button>
    <button
      type="button"
      onClick={() => rejectSuggestion(row.id)}
      className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
    >
      Reject
    </button>
  </div>
)}
{suggestionStatus[row.id] === "accepted" && row.suggestedChoice && (
  <div className="flex items-center gap-2 pl-5 pt-1">
    <span className="text-xs text-green-600">✓ AI suggestion [{row.suggestedChoice}] accepted</span>
    <button
      type="button"
      onClick={() => undoSuggestion(row.id)}
      className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
    >
      Undo
    </button>
  </div>
)}
{suggestionStatus[row.id] === "rejected" && row.suggestedChoice && (
  <div className="flex items-center gap-2 pl-5 pt-1">
    <span className="text-xs text-slate-400">✗ AI suggestion [{row.suggestedChoice}] rejected</span>
    <button
      type="button"
      onClick={() => undoSuggestion(row.id)}
      className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
    >
      Undo
    </button>
  </div>
)}
```

- [ ] **Step 6: Add "Accept All" button and chunk failure banner to footer**

In the Phase 2 footer section, find the `{/* Merge mode */}` block and add these two blocks immediately before it:

```tsx
{/* AI suggestion error/chunk warning banner */}
{suggestWarnings.length > 0 && (
  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
    <p className="text-xs font-medium text-amber-800">
      AI suggestions incomplete — {suggestWarnings.length} issue(s) encountered. Affected questions show no suggestion.
    </p>
    <ul className="mt-1 space-y-0.5">
      {suggestWarnings.map((w, i) => (
        <li key={i} className="text-xs text-amber-700">{w.reason}</li>
      ))}
    </ul>
  </div>
)}

{/* Accept All Suggestions bulk action */}
{suggestState === "done" && Object.values(suggestionStatus).some((s) => s === "suggested") && (
  <button
    type="button"
    onClick={acceptAllSuggestions}
    className="w-full text-sm font-medium border border-violet-200 bg-violet-50 text-violet-700 px-4 py-2 rounded-lg hover:bg-violet-100 transition-colors"
  >
    Accept All Suggestions
  </button>
)}
```

- [ ] **Step 7: Verify TypeScript compiles clean**

```bash
npx tsc --noEmit
```

Expected: no new errors.

- [ ] **Step 8: Run full test suite**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 9: Commit**

```bash
git add src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx
git commit -m "feat(ui): add AI answer suggestions with per-row Accept/Reject/Undo and bulk Accept All"
```

---

## Self-Review Checklist

**Spec coverage:**
- ✅ Explicit "Generate AI Suggestions" button (Task 4 Step 4)
- ✅ Chunked Gemini calls, 15 per chunk (Task 2 `CHUNK_SIZE = 15`)
- ✅ 15s timeout per chunk with graceful fallback (Task 2 `DEFAULT_TIMEOUT_MS`)
- ✅ Server-side JSON validation (Task 2 `validateChunkResponse`)
- ✅ Structured warnings `{ id?, chunk, reason }` (Tasks 2, 3)
- ✅ Duplicate ID dedup with last-write-wins (Task 3)
- ✅ `suggestedChoice` vs `correctChoice` separation (Task 4 Step 1)
- ✅ State machine: `suggested → accepted | rejected`, Undo resets to `suggested` (Task 4 Steps 2–3)
- ✅ Undo restores `previousCorrectChoice` snapshot (Task 4 Step 3 `undoSuggestion`)
- ✅ Bulk "Accept All" skips rejected rows (Task 4 Step 3 `acceptAllSuggestions`)
- ✅ AI is optional — commit button never requires AI (Task 4; no changes to `validatePreview`)
- ✅ `suggestedChoice` never appears in commit payload (only `correctChoice` sent to server)
- ✅ GEMINI_API_KEY missing → 503 before any processing (Task 3)
- ✅ `@google/generative-ai` added to external packages (Task 1 Step 3)
