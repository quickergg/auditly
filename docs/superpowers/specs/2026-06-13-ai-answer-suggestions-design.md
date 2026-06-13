# AI Answer Suggestions — Design Spec

**Date:** 2026-06-13
**Feature location:** `ImportQuestionsModal` (Phase 2 preview) + new API route
**Status:** Approved for implementation

---

## Overview

After faculty import questions from a PDF or CSV, they may trigger an optional "Generate AI Suggestions" action in the preview modal. The system sends the extracted questions to Gemini AI (server-side) and returns a suggested correct answer per question. Faculty review suggestions individually or in bulk before committing to the question bank. AI suggestions are purely advisory — they never write to the database and never affect grading.

---

## 1. Field Glossary

| Field | Owner | Meaning |
|---|---|---|
| `suggestedChoice` | Client-only (PreviewRow) | AI-generated recommendation — never persisted |
| `correctChoice` | PreviewRow → DB | Authoritative answer used for grading and OMR |
| `suggestionStatus` | Client-only | UI interaction state: `"suggested" \| "accepted" \| "rejected"` |

`suggestedChoice` and `suggestionStatus` are ephemeral — they live only in the modal's React state and are never sent to the server. Only `correctChoice` is included in the commit payload and written to the database.

---

## 2. Architecture

### New API route

`POST /api/exams/[id]/suggest-answers`

- **Auth:** `requireRole(["FACULTY"])` + `facultyId` guard + exam ownership check (same pattern as `import-questions` route)
- **No DB writes** — suggestions only
- **Request body:**
  ```ts
  {
    questions: {
      id: string;           // client row UUID — stable across reordering
      prompt: string;
      choices: Record<string, string>;  // e.g. { A: "...", B: "...", C: "..." }
    }[]
  }
  ```
- **Response:**
  ```ts
  {
    suggestions: { id: string; suggestedChoice: string | null }[];
    warnings: { id?: string; chunk: number; reason: string }[];
  }
  ```

### New library file

`src/lib/gemini-client.ts` — exports one function:

```ts
suggestAnswers(
  chunks: QuestionInput[][],
  signal: AbortSignal
): Promise<{ results: SuggestionResult[]; warnings: ChunkWarning[] }>
```

### Environment variable

```
GEMINI_API_KEY=your-key-here
```

If `GEMINI_API_KEY` is not set, the route returns 503: `"AI suggestions are not configured on this server."`

### Package

`@google/generative-ai` (official Google SDK)  
Model: `gemini-1.5-flash` (free tier: 15 RPM, 1M tokens/day)

---

## 3. Chunking & Gemini Integration

**Chunk size:** `CHUNK_SIZE = 15` questions per Gemini call (configurable constant).

**Processing:** Chunks are sent sequentially (not in parallel) to stay within the free-tier rate limit.

**Per-chunk timeout:** 15 seconds via `AbortSignal.timeout(15_000)`. A timed-out chunk produces `suggestedChoice: null` for all its questions and adds a structured warning.

**Duplicate ID guard:** Before chunking, the server checks all input `id` values for uniqueness. Duplicates are deduplicated (last entry wins) and a warning is emitted per duplicate.

### Prompt schema (sent once per chunk)

```
You are answering multiple-choice exam questions.
For each question, select the single best answer from the provided choices.

Return ONLY valid JSON — no explanation, no markdown, no extra keys.

Format:
[
  { "id": "<string>", "answer": "<letter>" | null }
]

Rules:
- "answer" must be exactly one of the provided choice letters (e.g. "A", "B", "C")
- Use null if you cannot determine the correct answer
- Do not include any text outside the JSON array

Questions:
1. [id: abc123] What is the capital of France?
   A. Berlin
   B. Paris
   C. Madrid
...
```

### Server-side validation of Gemini response

After receiving a chunk response:
1. Parse as JSON — if malformed, log `rawResponse.slice(0, 500)` to server console, mark all chunk questions as `null`, emit a warning.
2. For each `{ id, answer }` in the parsed array:
   - Uppercase the `answer` letter
   - Check it exists as a key in that question's `choices` — if not (or if `null`), normalize to `null`
3. Questions not present in the parsed array (omitted by Gemini) default to `null`.

Server logs include the raw Gemini snippet on failure for prompt-tuning purposes. This data is never sent to the client.

---

## 4. UI

All changes are contained within `ImportQuestionsModal.tsx`. No new React components.

### New PreviewRow fields

```ts
type PreviewRow = {
  // ... existing fields ...
  suggestedChoice?: string;           // AI recommendation (ephemeral)
  previousCorrectChoice?: string | null; // snapshot before Accept, for Undo
};
```

### New modal state

```ts
suggestionStatus: Record<string, "suggested" | "accepted" | "rejected">
suggestState: "idle" | "loading" | "done" | "error"
suggestWarnings: { id?: string; chunk: number; reason: string }[]
```

### Suggestion state machine (per row)

```
idle ──────────────────────────────────────────────────────► (no badge shown)
        ↓ Generate AI Suggestions (server returns result)
    suggested ──► accepted (Accept clicked)  ──► suggested (Undo)
              └──► rejected (Reject clicked) ──► suggested (Undo)
```

No automatic transitions. Faculty actions drive all state changes.

### "Generate AI Suggestions" button

- Location: Phase 2 header, right of the question count label
- Visible when `suggestState === "idle" || "error"`
- Shows spinner + "Generating…" when `suggestState === "loading"`
- Disabled during loading or saving

On click:
1. Set `suggestState = "loading"`
2. POST to `/api/exams/[id]/suggest-answers` with current `previewRows` mapped to `{ id, prompt, choices }`
3. On success: populate `previewRows[i].suggestedChoice`, set `suggestionStatus[id] = "suggested"` for each non-null result, set `suggestState = "done"`
4. On API error: set `suggestState = "error"`, show error banner — faculty can retry

### Per-question suggestion badge

Shown below the choice list of a row when `suggestionStatus[row.id]` is defined:

**State: `"suggested"`**
```
💡 AI suggests: [C]   [Accept]  [Reject]
```

**State: `"accepted"`**
```
✓ AI suggestion [C] accepted   [Undo]
```

**State: `"rejected"`**
```
✗ AI suggestion [C] rejected   [Undo]
```

**Accept action:**
1. Snapshot `row.correctChoice` → `row.previousCorrectChoice`
2. Set `row.correctChoice = row.suggestedChoice`
3. Set `suggestionStatus[id] = "accepted"`

**Reject action:**
1. Set `suggestionStatus[id] = "rejected"` (correctChoice unchanged)

**Undo action (from either terminal state):**
1. If previously accepted: restore `row.correctChoice = row.previousCorrectChoice`
2. Set `suggestionStatus[id] = "suggested"`
3. `suggestedChoice` remains available for re-accept

### Bulk action

**"Accept All Suggestions" button** — shown in the Phase 2 footer when `suggestState === "done"` and at least one row has `suggestionStatus === "suggested"`.

Behaviour: iterates all `previewRows`, applies Accept action to every row where `suggestionStatus[id] === "suggested"`. Rows with `"rejected"` status are always skipped — dismissed always wins.

### Warning banner

If `suggestWarnings.length > 0` after generation, an amber collapsible banner shows above the preview rows:
```
AI suggestions incomplete — N chunk(s) failed. Affected questions show no suggestion.
```

### AI is optional

The "Generate AI Suggestions" button is always optional. Faculty may skip it entirely and fill `correctChoice` manually. The commit button does not require AI to have been used. No field is AI-required for exam completeness or publication.

---

## 5. Server-side Commit Integrity

The existing pre-transaction validation in `POST /api/exams/[id]/questions` already enforces:
- `correctChoice` must be one of the question's non-empty submitted choices

This rule applies equally to AI-assisted and manually-set answers. `suggestedChoice` and `suggestionStatus` are never sent in the commit payload. The server has no concept of "AI origin" — it validates only the final `correctChoice` value, regardless of how faculty arrived at it.

This prevents tampered or stale AI suggestions from bypassing validation via direct API calls.

---

## 6. Grading Source of Truth

Only `correctChoice` is persisted to the `Question` table and used by all downstream systems (OMR scoring, results export, student view). `suggestedChoice` exists only in client React state during the import modal session and is discarded when the modal closes.

AI suggestions must never appear in, influence, or be inferred from any grading or scoring path.

---

## 7. Out of Scope

- Confidence scoring or reasoning explanations (V2)
- Per-question progress indicators during generation (V2)
- "Show unanswered only" filter toggle (V2)
- AI provider swapping or fallback (V2)
- Usage analytics or per-faculty quota tracking (V2)
- Student-facing AI features of any kind
