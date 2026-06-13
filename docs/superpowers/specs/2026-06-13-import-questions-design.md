# Import Questions via File Upload — Design Spec

**Date:** 2026-06-13
**Feature location:** `/faculty/exams/[examId]/questions`
**Status:** Approved for implementation

---

## Overview

Faculty members can upload a PDF (digital, not scanned) or CSV file containing a questionnaire. The system extracts question text and answer choices, presents an inline-editable preview, validates before commit, and merges into the exam's question bank using the existing save endpoint.

---

## 1. Architecture & Data Model

### DB change

A nullable `choicesMeta Json?` column is added to the `Question` model via Prisma migration. It stores the original extracted structure from the import:

```json
{ "choices": { "A": "...", "B": "...", "C": "...", "D": "..." } }
```

The existing `choiceA–E` and `correctChoice` columns remain canonical. `choicesMeta` is populated only on import and is surfaced in the preview modal; it does not affect any runtime system (scoring, OMR, student view).

### New API route

`POST /api/exams/[id]/import-questions`

- Auth: `FACULTY` role + exam ownership required
- Accept: `multipart/form-data`, single `file` field
- Allowed MIME: `text/csv`, `application/pdf`
- Max size: 5 MB
- **No DB writes** — parse only, returns extracted questions to the client

### ParsedQuestion shape (client-facing)

```ts
type ParsedQuestion = {
  prompt: string;
  choices: Record<string, string>; // e.g. { A: "...", B: "...", C: "...", D: "..." }
  correctChoice: string | null;
}
```

`number` and `correctChoice` assignment happen in the preview step.

### Save flow

After preview confirmation the client calls the **existing** `POST /api/exams/[id]/questions` endpoint. No new save route.

### New dependency

`pdf-parse` (MIT) added as a production dependency.

---

## 2. Parsing Pipeline

Single pure function in `src/lib/import-questions-parser.ts`:

```ts
parse(text: string): { questions: ParsedQuestion[], warnings: ParseImportWarning[] }
```

The API route handles file-to-text extraction, then calls this function.

### CSV extraction

Split by newlines, trim each row, skip blank rows. First non-empty column = prompt; remaining non-empty columns = choices mapped to `A`, `B`, `C`… in order (no upper-bound assumed). Sparse rows (fewer columns than expected) are accepted without error.

### PDF extraction

Buffer passed to `pdf-parse`. If extracted text is fewer than 20 characters the route returns 422: *"This PDF appears to be scanned. Please use a digitally-created PDF or CSV."*

### Structure detection — state machine

The parser maintains three state slots: `currentQuestion`, `currentChoiceKey`, `currentBuffer`. Processes lines one at a time:

| Line pattern | Action |
|---|---|
| `/^\d+[.)]\s*/` | Flush in-progress question/choice → open new question, buffer remainder as prompt start |
| `/^[A-Za-z][.)]\s*/` or `/^\([A-Za-z]\)\s*/` | Flush current choice → open new choice (letter uppercased), buffer remainder as choice text start |
| Anything else | Append to whichever buffer is currently open (question prompt or choice text) — nothing is discarded |

Blank lines do not flush context. At end-of-input the final in-progress question is flushed.

### Post-parsing validation (server-side)

Each candidate question is checked before inclusion in the response:

- Non-empty prompt → required
- At least 2 choices → required
- `correctChoice` is set to `null` explicitly if not detected (never `undefined`)

Failures move the entry to `warnings` with `severity: "critical"` and exclude it from `questions`.

### Duplicate number handling

If two entries would receive the same auto-assigned number, both are kept — the second is renumbered sequentially (+1). A `severity: "warning"` entry is added to `warnings`.

---

## 3. API Response Shape

Always HTTP 200 if parsing ran (even partially). Hard errors (400/413/415/422/500) are thrown only before parsing begins.

```ts
type ImportResponse = {
  status: "success" | "partial_success" | "empty_result";
  questions: ParsedQuestion[];
  warnings: ParseImportWarning[];
}

type ParseImportWarning = {
  source: string;        // e.g. "Question 3", "Row 7"
  reason: string;        // human-readable
  severity: "info" | "warning" | "critical";
}
```

**Status semantics:**
- `success` — all detected candidates passed validation
- `partial_success` — some candidates were excluded (at least one `critical` warning)
- `empty_result` — zero valid questions extracted (surfaced as Phase 1 error banner)

---

## 4. UI & User Flow

### Entry point

"Import from File" button added to the `QuestionsEditor` toolbar. Visible only when `readOnly === false`. Opens `ImportQuestionsModal`.

**Files:**
- `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx` (new)
- `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` (add button + modal state)

### Phase 1 — Upload

Modal with a file drop zone accepting `.csv` and `.pdf`. After file selection a "Parse" button fires the import API. Spinner during request.

Error states:
- Hard API errors → inline error banner, faculty can retry without closing modal
- `empty_result` status → inline error banner
- `critical` warnings → collapsible "Skipped entries" panel shown above the preview table when transitioning to Phase 2

### Phase 2 — Editable Preview

Scrollable table of extracted questions. Each row contains:

- Editable question number
- Editable prompt field
- Editable choice fields — **only detected choices rendered initially**
- **"+ Add choice"** button per row — appends the next available letter (e.g. adds E if A–D exist)
- Per-choice delete button
- Correct answer selector — reflects current choice keys on that row, updates dynamically
- Row delete button (×)

Warning display by severity:
- `info` → collapsed by default in a summary banner
- `warning` → surfaced inline per affected row
- `critical` → shown in the "Skipped entries" panel above the table

### Phase 3 — Merge & Validation

Footer with two merge options (radio):

- **Replace all** — overwrites all existing questions
- **Append** — adds imported questions after the last existing question number (strictly sequential, no slot-filling)

**Pre-commit validation (client-side, runs before the commit button is enabled):**

| Check | Blocks commit? |
|---|---|
| Any question with empty prompt | Yes |
| Any question with fewer than 2 choices | Yes |
| Any question with `correctChoice: null` | No — surfaced as count badge ("N questions have no answer selected") |

If `totalItems` would be exceeded a yellow banner warns the faculty; they can still proceed.

On confirm → `POST /api/exams/[id]/questions` → modal closes → `router.refresh()`.

---

## 5. Server-side Commit Validation

The existing `POST /api/exams/[id]/questions` route gets a pre-transaction validation pass:

- Non-empty prompt per question
- At least 2 non-empty choices per question
- `correctChoice` is one of the submitted choice keys

Returns 400 with a structured error listing failing question numbers if any check fails. This mirrors client-side Phase 3 validation and prevents bypass via direct API calls.

---

## 6. Hard Error Reference

| Condition | HTTP | Message |
|---|---|---|
| File > 5 MB | 413 | "File exceeds 5 MB limit." |
| Unsupported MIME | 415 | "Only PDF and CSV files are supported." |
| PDF text < 20 chars | 422 | "This PDF appears to be scanned. Please use a digitally-created PDF or CSV." |
| pdf-parse throws | 500 | "Could not read the PDF. The file may be corrupted." |
| Zero valid questions | 200 (`empty_result`) | Surfaced in UI, not a hard error |

---

## 7. Out of Scope

- Image / scanned PDF OCR (rejected at API boundary)
- LLM-assisted cleanup
- Analytics on `detectedPattern`
- Changes to student exam view, OMR scoring, or results export
