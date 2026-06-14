# AI Question Tagging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically tag exam questions with topic, difficulty, and cognitive level using Gemini at import time and on-demand in the Questions Editor, then surface class-level analytics by difficulty and cognitive level on the faculty results page.

**Architecture:** Approach A — two independent Gemini operations. `tagQuestions()` is a second function in `gemini-client.ts` (separate from `suggestAnswers`). A stateless `POST /api/exams/[id]/tag-questions` route returns tags without DB writes. A transactional `POST /api/exams/[id]/apply-tags` route persists tags for the **Questions Editor only**. The import modal persists tags through the existing bulk save route (`POST /api/exams/[id]/questions`) — `apply-tags` is not used in the import flow.

**Global invariant:** AI tagging is derived metadata only. It must never affect grading, scoring, or correct answers. `aiDifficulty`, `aiCognitiveLevel`, and AI-suggested `topic` values are never read by any grading, OMR, or scoring logic.

**Question set lifecycle:** Only the current question set owns AI tags. A re-import resets the system — `deleteMany + createMany` wipes all previous AI tags along with questions. The editor's "Generate AI Tags" applies only to the current DB snapshot. These two surfaces never conflict because they operate on different states (preview vs. persisted).

**Tech Stack:** Next.js 14 App Router, Prisma 5.18 / SQLite, `@google/generative-ai` SDK v0.24.1, Zod, Tailwind CSS

---

## Section 1: Data Model

### New fields on `Question`

```prisma
aiDifficulty     String?  // "Easy" | "Medium" | "Hard"
aiCognitiveLevel String?  // "Remember" | "Understand" | "Apply" | "Analyze" | "Evaluate" | "Create"
```

`topic String?` already exists and is unchanged.

SQLite stores these as string columns (same pattern as `correctChoice` and `status`). Enum validation is enforced at the application layer via Zod — never rely on DB-level constraints.

### Ownership rules (explicit and final)

| Field | Owner | Write rule |
|---|---|---|
| `topic` | Faculty | AI fills only when null. In `retagMode`, AI may overwrite. |
| `aiDifficulty` | AI only | Always written by AI. No manual edit UI in V1. |
| `aiCognitiveLevel` | AI only | Always written by AI. No manual edit UI in V1. |

Faculty cannot edit `aiDifficulty` or `aiCognitiveLevel` through any UI in V1. All AI field modifications happen via "Tag Missing with AI" or "Re-tag All" actions.

### Zod enums (server validation)

```ts
export const difficultyEnum = z.enum(["Easy", "Medium", "Hard"]);
export const cognitiveLevelEnum = z.enum([
  "Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"
]);
```

Added to `src/lib/validation/exam.ts`. `bulkQuestionsSchema` gains:
```ts
aiDifficulty: difficultyEnum.optional(),
aiCognitiveLevel: cognitiveLevelEnum.optional(),
```

### Casing normalization

In `validateTagResponse()`, normalize before enum check: `.trim()` + capitalize first letter. Invalid values fall back to `null` with a warning — graceful degradation, never hard rejection. Mirrors the pattern in `validateChunkResponse`.

---

## Section 2: AI Tagging Service

### New types in `gemini-client.ts`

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

### New functions in `gemini-client.ts`

```ts
export function buildTagPrompt(questions: TagInput[]): string
export function validateTagResponse(
  raw: unknown,
  questions: TagInput[],
  chunkIdx: number
): { results: TagResult[]; warnings: TagWarning[] }
export async function tagQuestions(
  questions: TagInput[],
  chunkSize = CHUNK_SIZE,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<TagQuestionsResult>
```

`tagQuestions` uses the same pattern as `suggestAnswers`: 15 questions/chunk, sequential, 60s timeout per chunk, `clearTimeout` in `finally`, fence-strip regex, per-chunk graceful failure (nulls + warning).

**Retry strategy:** On 429 (rate limit) or timeout, auto-retry the chunk once after a 3-second backoff before falling back to nulls + warning. Only one retry per chunk — no exponential backoff in V1.

**Shared Gemini output constraint (applies to both `suggestAnswers` and `tagQuestions`):** All Gemini outputs must conform to strict JSON schema validation. Any output that fails JSON parsing, returns a non-array, or contains fields outside the defined schema is treated as a null batch for that chunk. Partial arrays are accepted — missing entries filled with nulls. Invalid enum values normalized via `validateTagResponse`; unrecoverable invalid values set to null with a warning. This is the single source of truth for how both Gemini operations handle bad output.

Prompt instructs Gemini to return JSON array:
```json
[{ "id": "...", "topic": "...", "difficulty": "Easy|Medium|Hard", "cognitiveLevel": "Remember|..." }]
```

`validateTagResponse` normalizes casing, validates against allowed values, fills missing entries with nulls.

### `POST /api/exams/[id]/tag-questions`

- `export const runtime = "nodejs"`
- Auth: `requireRole(["FACULTY"])` + `facultyId` guard + exam ownership
- 503 if `GEMINI_API_KEY` not set
- Body: `{ questions: [{ id, prompt, choices }] }` — client sends only the questions it wants tagged
- Calls `tagQuestions(questions)`
- Returns `{ tags, warnings }`
- **No DB writes** — persistence is the caller's responsibility
- Catch block returns 502

### `POST /api/exams/[id]/apply-tags`

- `export const runtime = "nodejs"`
- Auth: `requireRole(["FACULTY"])` + `facultyId` guard + exam ownership
- Body:
  ```ts
  {
    tags: {
      id: string;
      topic: string | null;
      aiDifficulty: string | null;
      aiCognitiveLevel: string | null;
      capturedAt: string; // ISO timestamp from client, captured after tag-questions response
    }[];
    retagMode: boolean;
  }
  ```
- Pre-flight: fetch all current questions for exam `{ id, topic, updatedAt }`
- For each incoming tag:
  - `id` not in question set → skip silently, add to `skippedWarnings`
  - `question.updatedAt > capturedAt` → skip, add to `staleWarnings` (stale tag guard)
  - Otherwise → include in transaction
- If `validTags` is empty → return `{ ok: true, updated: 0, warnings }` without calling `$transaction`
- Transaction:
  ```ts
  prisma.$transaction(
    validTags.map(tag =>
      prisma.question.update({
        where: { id: tag.id },
        data: {
          ...(retagMode || currentTopicMap.get(tag.id) === null
            ? { topic: tag.topic }
            : {}),
          aiDifficulty: tag.aiDifficulty,
          aiCognitiveLevel: tag.aiCognitiveLevel,
        },
      })
    )
  )
  ```
- Returns `{ ok: true, updated: number, warnings: [...skippedWarnings, ...staleWarnings] }`
- Validates incoming `aiDifficulty`/`aiCognitiveLevel` against Zod enums before transaction
- Catch block returns 500

---

## Section 3: Import Modal Integration

### `PreviewRow` additions (ephemeral, client-only)

```ts
aiTopic?: string | null;
aiDifficulty?: string | null;
aiCognitiveLevel?: string | null;
```

Never appear in `previewRowToSavePayload` directly — handled by save payload rules below.

### New state

```ts
tagState: "idle" | "loading" | "done" | "error"
tagWarnings: TagWarning[]
```

### AI tag lifecycle in import modal

AI tags are **ephemeral until the bulk save completes**. Tags returned by `tag-questions` live only in preview state (`PreviewRow.aiTopic`, `.aiDifficulty`, `.aiCognitiveLevel`). They are persisted to the DB only when faculty clicks "Save All Questions", which includes them in the `POST /api/exams/[id]/questions` payload. `apply-tags` is NOT used in the import flow.

AI tagging is **optional and does NOT block saving.** Faculty can save without tagging. Untagged fields are null in the DB; faculty can run "Generate AI Tags" in the Questions Editor later.

### Tag button behavior

| `tagState` | Button label | Behavior |
|---|---|---|
| `"idle"` or `"error"` | "Generate AI Tags" | Sends all preview rows; fills AI fields on each row |
| `"done"` | "Regenerate AI Tags" | Resets tag fields on all rows, re-sends all; overwrites existing |

Button disabled during `tagState === "loading"`, during answer suggestion loading, and during save.

### `handleTag` function

1. Reset `tagState` to `"loading"`, clear `tagWarnings`
2. Clear `aiTopic`, `aiDifficulty`, `aiCognitiveLevel` from all preview rows
3. Call `POST /api/exams/[id]/tag-questions` with all preview rows as `{ id, prompt, choices }`
4. On response: write `aiTopic`, `aiDifficulty`, `aiCognitiveLevel` onto matching preview rows by `id`
5. Set `tagState = "done"`, store warnings

### Per-row chip display (review-only)

After tagging, each row shows read-only chips:
- Topic chip: text label, `bg-slate-100 text-slate-700`
- Difficulty chip: color-coded per mapping
- Cognitive level chip: color-coded per mapping

No inline editing of any AI field inside the import modal. Faculty edits happen in the Questions Editor after save.

### Color mapping (consistent across all surfaces)

**Difficulty:**
| Value | Classes |
|---|---|
| Easy | `bg-emerald-100 text-emerald-700` |
| Medium | `bg-amber-100 text-amber-700` |
| Hard | `bg-red-100 text-red-700` |

**Cognitive Level:**
| Value | Classes |
|---|---|
| Remember | `bg-slate-100 text-slate-600` |
| Understand | `bg-blue-100 text-blue-700` |
| Apply | `bg-indigo-100 text-indigo-700` |
| Analyze | `bg-purple-100 text-purple-700` |
| Evaluate | `bg-orange-100 text-orange-700` |
| Create | `bg-red-100 text-red-700` |

### Save payload rules (ownership enforced in `previewRowToSavePayload`)

| Field | Payload value |
|---|---|
| `topic` | `row.topic` if set, else `row.aiTopic` if tagged, else omit |
| `aiDifficulty` | `row.aiDifficulty` if present, else omit |
| `aiCognitiveLevel` | `row.aiCognitiveLevel` if present, else omit |

Faculty-entered `topic` always wins over AI-generated `aiTopic`. Precedence enforced in the client, not the API.

### Passive notice for re-import

When `tagState === "idle"` and the exam already has questions (re-import scenario), show:
> *"Re-importing will reset AI tags from the previous import. Run 'Tag with AI' to regenerate them."*

Renders as `text-xs text-amber-600` near the tag button area.

### Known behavior (V1)

Re-importing a question set clears all AI tags because the save route does `deleteMany + createMany`. Faculty must re-tag after re-import if they want tags preserved.

### Edge cases

1. Partial chunk failure → affected rows show no chips; warning banner lists failed chunks
2. CSV includes faculty-entered `topic` → `row.topic` is set → save uses that, `aiTopic` ignored even if tagging ran
3. Faculty tags → edits a question prompt → chips remain from pre-edit prompt (stale but acceptable in V1; Re-tag All clears them)

---

## Section 4: Questions Editor Integration

### Per-row tag chip display

Each question row gains a read-only chip strip below the prompt showing `topic`, `aiDifficulty`, `aiCognitiveLevel` using the Section 3 color mapping. Null values render no chip.

**AI chips are informational only in the editor — all modifications are performed via "Tag Missing with AI" or "Re-tag All" actions, never inline.**

`topic` remains editable through the existing `⋯ → Edit` flow (faculty-owned). `aiDifficulty` and `aiCognitiveLevel` have no manual edit UI in V1.

### Header button behavior

| Button | When shown | Questions sent |
|---|---|---|
| "Generate AI Tags" | Always (when not loading) | Only questions where any of `topic`, `aiDifficulty`, `aiCognitiveLevel` is null |
| "Regenerate AI Tags" | After first successful tag run (`retagMode = true`) | All questions, ignoring null check |

Both buttons disabled during `editorTagState === "loading"` and during any save operation.

### Editor tag state

```ts
editorTagState: "idle" | "loading" | "done" | "error"
editorTagWarnings: TagWarning[]
retagMode: boolean  // true after first successful tag run
```

### Two-step server flow

**Step 1:** `POST /api/exams/[id]/tag-questions` (Section 2 route). Returns `{ tags, warnings }`. No DB writes.

Client captures `capturedAt = new Date().toISOString()` immediately after response. Each tag entry carries this timestamp to Step 2. **The staleness guard is advisory only — client clock drift or rapid sequential edits may cause false positives. Worst outcome is a skipped tag that faculty can resolve by re-running "Generate AI Tags". This is acceptable in V1.**

**Step 2:** `POST /api/exams/[id]/apply-tags` (Section 2 route). Handles staleness guard and ownership rules server-side.

After Step 2 succeeds, call `router.refresh()` to re-fetch updated question data. No optimistic state needed.

### Ownership rules in `apply-tags` (restatement for clarity)

| Field | Normal mode (`retagMode = false`) | Re-tag mode (`retagMode = true`) |
|---|---|---|
| `topic` | Write only if current DB value is null | Always write (AI may overwrite faculty topic) |
| `aiDifficulty` | Always write | Always write |
| `aiCognitiveLevel` | Always write | Always write |

`retagMode = true` for `topic` is the only case where the faculty-wins rule is suspended. Requires explicit "Re-tag All" intent.

### Edge cases

1. All questions deleted between Step 1 and Step 2 → all entries skipped → `updated: 0` with warnings → no transaction error
2. Partial staleness → stale questions skipped, fresh ones updated → partial success with stale warnings shown in dismissible banner
3. Faculty edits a topic between Step 1 and Step 2 in normal mode → `updatedAt` guard catches it → that question skipped → faculty topic preserved
4. `validTags` empty after filtering → skip transaction, return `{ ok: true, updated: 0, warnings }`

---

## Section 5: Faculty Results Analytics

Two new panels added to `/faculty/exams/[examId]/results/page.tsx`, placed after the existing Topic Breakdown card. Server-computed from data already fetched — no Prisma query changes needed (`answers: { include: { question: true } }` already provides `aiDifficulty` and `aiCognitiveLevel`).

**Analytics disclaimer (must be visible on both panels):** These stats are conditional performance on tagged question subsets — they are NOT exam-wide performance metrics. Low coverage (few tagged questions) makes the percentages unreliable. The coverage line and unmapped notice (defined below) are the primary mechanism for communicating this to faculty.

### Helper functions

```ts
function buildDifficultyStats(answers: AnswerWithQuestion[]): {
  stats: { level: "Easy"|"Medium"|"Hard"; correct: number; total: number; rate: number }[];
  taggedQuestions: number;
  totalQuestions: number;
}

function buildCognitiveLevelStats(answers: AnswerWithQuestion[]): {
  stats: { level: BloomLevel; correct: number; total: number; rate: number }[];
  taggedQuestions: number;
  totalQuestions: number;
}
```

Both group by the AI field across all submitted attempts' answers. Skip nulls. `totalQuestions` = unique `questionId` count in answers. `taggedQuestions` = unique questions with non-null field.

Denominator per row = only questions tagged with that field (not total exam questions). This means stats reflect performance on tagged questions only.

### Panel visibility guard

```ts
showDifficultyPanel = total > 0 && difficultyStats.taggedQuestions >= 2
showCognitivePanel  = total > 0 && cognitiveStats.taggedQuestions >= 2
```

`>= 2` threshold prevents meaningless single-question percentages.

### Panel header (both panels)

- Title: "Difficulty Breakdown" / "Cognitive Level Breakdown"
- Secondary label: `AI-derived analytics` in `text-xs text-slate-400 italic` — visually distinguishes from faculty-owned Topic Breakdown

### Coverage line (always shown when panel is visible)

```
Difficulty Coverage: 45 of 75 questions tagged (60%)
```

Renders as `text-xs text-slate-400`. Gives faculty immediate signal on stat reliability.

### Unmapped notice (shown when `taggedQuestions < totalQuestions`)

```
⚠ 30 questions missing difficulty tags — run "Tag Missing with AI" in the Questions Editor to improve coverage.
```

Renders as `text-xs text-amber-600` below the coverage line.

### Per-row display

Same `AnimatedBar` pattern as Topic Breakdown. Each row: `level name · correct/total · rate%`.

**Low sample warning:** When a row's `total < 3`, append `⚠ small sample` in `text-xs text-slate-400` below the bar. Prevents misinterpretation of a single Hard question at 100%.

### Sorting

- Difficulty: Easy → Medium → Hard (natural scale order, not by rate)
- Cognitive: Remember → Understand → Apply → Analyze → Evaluate → Create (Bloom's order, not by rate)

Faculty reads these as structural progressions, not intervention rankings (unlike Topic Breakdown which sorts weakest-first).

### Panel visibility summary

| Condition | Difficulty panel | Cognitive panel |
|---|---|---|
| `total === 0` | Hidden | Hidden |
| `taggedQuestions < 2` | Hidden | Hidden |
| `taggedQuestions >= 2` | Shown | Shown |
| `taggedQuestions < totalQuestions` | + coverage + unmapped notice | + coverage + unmapped notice |

---

## File Map

| Action | File |
|---|---|
| Modify | `prisma/schema.prisma` — add `aiDifficulty`, `aiCognitiveLevel` to `Question` |
| Migrate | `prisma/migrations/…` — `npx prisma migrate dev --name add_ai_tag_fields` |
| Modify | `src/lib/validation/exam.ts` — add `difficultyEnum`, `cognitiveLevelEnum`, update `bulkQuestionsSchema` and `patchQuestionSchema` |
| Modify | `src/lib/gemini-client.ts` — add `TagInput`, `TagResult`, `TagWarning`, `TagQuestionsResult`, `buildTagPrompt`, `validateTagResponse`, `tagQuestions` |
| Create test | `src/lib/__tests__/gemini-client-tagging.test.ts` |
| Create | `src/app/api/exams/[id]/tag-questions/route.ts` |
| Create | `src/app/api/exams/[id]/apply-tags/route.ts` |
| Modify | `src/app/api/exams/[id]/questions/route.ts` — pass `aiDifficulty`, `aiCognitiveLevel` in `createMany` |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx` — tag state, `handleTag`, chips, save payload rules |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` — tag chips, editor tag state, "Tag Missing"/"Re-tag All" buttons |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` — `buildDifficultyStats`, `buildCognitiveLevelStats`, two new panels |
