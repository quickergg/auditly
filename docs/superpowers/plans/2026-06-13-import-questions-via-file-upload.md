# Import Questions via File Upload — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let faculty upload a digital PDF or CSV file on the Questions page and have the system extract, preview (inline-editable), and import structured exam questions into the question bank.

**Architecture:** A new pure-function parser library handles text→questions conversion; a new API route handles file-to-text extraction and calls the parser; a new modal component manages the 3-phase upload→preview→confirm flow and merges into the existing save endpoint.

**Tech Stack:** Next.js 14 App Router, TypeScript, Tailwind CSS, Zod, Prisma 5 (SQLite), `pdf-parse` (new dependency), Vitest.

---

## File Map

| Action | Path | Purpose |
|---|---|---|
| Install | `package.json` | add `pdf-parse` |
| Modify | `prisma/schema.prisma` | add `choicesMeta String?` to `Question` |
| Create | `src/lib/import-questions-parser.ts` | pure parse functions (text + CSV) |
| Create | `src/lib/__tests__/import-questions-parser.test.ts` | Vitest unit tests |
| Create | `src/app/api/exams/[id]/import-questions/route.ts` | parse-only POST endpoint |
| Modify | `src/lib/validation/exam.ts` | relax choice schema + add `choicesMeta` field |
| Modify | `src/app/api/exams/[id]/questions/route.ts` | add pre-transaction commit validation |
| Create | `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx` | 3-phase import modal |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` | add button + modal state |

---

## Task 1: Install pdf-parse

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install the package**

```bash
npm install pdf-parse
```

- [ ] **Step 2: Verify it appears in dependencies**

Open `package.json` and confirm `"pdf-parse"` appears under `"dependencies"`.

- [ ] **Step 3: Add a module type declaration**

Create `src/types/pdf-parse.d.ts`:

```ts
declare module "pdf-parse" {
  interface PDFData {
    text: string;
    numpages: number;
    info: Record<string, unknown>;
  }
  function pdfParse(dataBuffer: Buffer, options?: Record<string, unknown>): Promise<PDFData>;
  export = pdfParse;
}
```

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json src/types/pdf-parse.d.ts
git commit -m "chore: install pdf-parse for question import feature"
```

---

## Task 2: Prisma Migration — add choicesMeta

**Files:**
- Modify: `prisma/schema.prisma`

**Note:** The project uses SQLite where Prisma's `Json` type is not reliably supported. Follow the existing codebase pattern (`rawAnswers String`, `payload String`) and store JSON as a plain nullable `String`.

- [ ] **Step 1: Add the column to schema**

In `prisma/schema.prisma`, inside the `Question` model, add after `topic`:

```prisma
  choicesMeta   String?  // JSON: { choices: Record<string, string> }
```

The full `Question` model should look like:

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
  correctChoice String // "A" | "B" | "C" | "D" | "E"
  topic         String?
  choicesMeta   String?  // JSON: { choices: Record<string, string> }

  attemptAnswers AttemptAnswer[]

  @@unique([examId, number])
}
```

- [ ] **Step 2: Run the migration**

```bash
npx prisma migrate dev --name add_question_choices_meta
```

Expected output: `The following migration(s) have been applied: .../add_question_choices_meta`

- [ ] **Step 3: Verify Prisma client regenerated**

```bash
npx prisma generate
```

Expected: `Generated Prisma Client`

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(db): add choicesMeta column to Question for import metadata"
```

---

## Task 3: Parser Library (TDD)

**Files:**
- Create: `src/lib/import-questions-parser.ts`
- Create: `src/lib/__tests__/import-questions-parser.test.ts`

### Step 1 — Write failing tests first

- [ ] **Create the test file**

`src/lib/__tests__/import-questions-parser.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parseText, parseCsv } from "../import-questions-parser";

// ── parseText ────────────────────────────────────────────────────────────────

describe("parseText", () => {
  it("returns empty result for empty string", () => {
    const r = parseText("");
    expect(r.questions).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
  });

  it("extracts questions with choices on separate lines", () => {
    const text = [
      "1. What is 2 + 2?",
      "A. 1",
      "B. 2",
      "C. 3",
      "D. 4",
      "",
      "2. What color is the sky?",
      "A. Red",
      "B. Blue",
      "C. Green",
      "D. Yellow",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(2);
    expect(r.questions[0].prompt).toBe("What is 2 + 2?");
    expect(r.questions[0].choices).toEqual({ A: "1", B: "2", C: "3", D: "4" });
    expect(r.questions[0].correctChoice).toBeNull();
    expect(r.questions[1].prompt).toBe("What color is the sky?");
  });

  it("extracts inline choices from a single line", () => {
    const text = [
      "1. What is 2 + 2?",
      "A. 1   B. 2   C. 3   D. 4",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].choices).toEqual({ A: "1", B: "2", C: "3", D: "4" });
  });

  it("concatenates multi-line question prompts", () => {
    const text = [
      "1. This is a long question",
      "that continues on the next line?",
      "A. Yes",
      "B. No",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions[0].prompt).toBe("This is a long question that continues on the next line?");
  });

  it("treats unmatched lines as continuations of the current buffer", () => {
    const text = [
      "1. Question one?",
      "A. First choice",
      "some extra text here",
      "B. Second choice",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].choices["A"]).toContain("First choice");
    expect(r.questions[0].choices["A"]).toContain("some extra text here");
    expect(r.questions[0].choices["B"]).toBe("Second choice");
  });

  it("skips questions with fewer than 2 choices and emits critical warning", () => {
    const text = [
      "1. Only one choice?",
      "A. Just this",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(0);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].severity).toBe("critical");
    expect(r.warnings[0].source).toContain("1");
  });

  it("skips questions with empty prompt and emits critical warning", () => {
    const text = [
      "1.",
      "A. Yes",
      "B. No",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(0);
    expect(r.warnings[0].severity).toBe("critical");
  });

  it("keeps both questions when source has duplicate number, emits warning", () => {
    const text = [
      "1. First version?",
      "A. A",
      "B. B",
      "",
      "1. Duplicate version?",
      "A. X",
      "B. Y",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions).toHaveLength(2);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].severity).toBe("warning");
    expect(r.warnings[0].reason).toContain("1");
  });

  it("recognizes (A) parenthesis label format", () => {
    const text = [
      "1. Question?",
      "(A) Choice A",
      "(B) Choice B",
      "(C) Choice C",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions[0].choices).toEqual({ A: "Choice A", B: "Choice B", C: "Choice C" });
  });

  it("recognizes A) label format", () => {
    const text = [
      "1. Question?",
      "A) Choice A",
      "B) Choice B",
    ].join("\n");
    const r = parseText(text);
    expect(r.questions[0].choices).toEqual({ A: "Choice A", B: "Choice B" });
  });

  it("supports more than 5 choices", () => {
    const text = [
      "1. Question with 6 choices?",
      "A. One",
      "B. Two",
      "C. Three",
      "D. Four",
      "E. Five",
      "F. Six",
    ].join("\n");
    const r = parseText(text);
    expect(Object.keys(r.questions[0].choices)).toHaveLength(6);
    expect(r.questions[0].choices["F"]).toBe("Six");
  });
});

// ── parseCsv ─────────────────────────────────────────────────────────────────

describe("parseCsv", () => {
  it("parses a basic CSV row into question + choices", () => {
    const r = parseCsv("What is 2+2?,1,2,3,4");
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].prompt).toBe("What is 2+2?");
    expect(r.questions[0].choices).toEqual({ A: "1", B: "2", C: "3", D: "4" });
    expect(r.questions[0].correctChoice).toBeNull();
  });

  it("handles quoted values with commas", () => {
    const r = parseCsv('"Question with, comma",Choice A,Choice B');
    expect(r.questions[0].prompt).toBe("Question with, comma");
    expect(r.questions[0].choices).toEqual({ A: "Choice A", B: "Choice B" });
  });

  it("skips rows with fewer than 2 choices and emits critical warning", () => {
    const r = parseCsv("Question,Only one choice");
    expect(r.questions).toHaveLength(0);
    expect(r.warnings[0].severity).toBe("critical");
  });

  it("skips blank rows silently", () => {
    const r = parseCsv("Q1,A,B\n\nQ2,A,B");
    expect(r.questions).toHaveLength(2);
    expect(r.warnings).toHaveLength(0);
  });

  it("skips rows with empty prompt and emits critical warning", () => {
    const r = parseCsv(",A,B,C");
    expect(r.questions).toHaveLength(0);
    expect(r.warnings[0].severity).toBe("critical");
  });

  it("maps columns beyond E to subsequent letters", () => {
    const r = parseCsv("Question?,A,B,C,D,E,F");
    expect(Object.keys(r.questions[0].choices)).toHaveLength(6);
    expect(r.questions[0].choices["F"]).toBe("F");
  });
});
```

- [ ] **Step 2: Run tests to confirm they all fail (no implementation yet)**

```bash
npx vitest run src/lib/__tests__/import-questions-parser.test.ts
```

Expected: All tests fail with `Cannot find module '../import-questions-parser'`

### Step 3 — Implement the parser

- [ ] **Create `src/lib/import-questions-parser.ts`**

```ts
export type ParsedQuestion = {
  prompt: string;
  choices: Record<string, string>;
  correctChoice: string | null;
};

export type ParseImportWarning = {
  source: string;
  reason: string;
  severity: "info" | "warning" | "critical";
};

export type ParseResult = {
  questions: ParsedQuestion[];
  warnings: ParseImportWarning[];
};

// ── CSV ──────────────────────────────────────────────────────────────────────

function parseCsvRow(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
}

export function parseCsv(text: string): ParseResult {
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const questions: ParsedQuestion[] = [];
  const warnings: ParseImportWarning[] = [];

  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (!line.trim()) return;
    const cols = parseCsvRow(line);
    const prompt = cols[0] ?? "";
    const choiceCols = cols.slice(1).filter((c) => c.length > 0);
    const source = `Row ${idx + 1}`;

    if (!prompt) {
      warnings.push({ source, reason: "Empty prompt — row skipped.", severity: "critical" });
      return;
    }
    if (choiceCols.length < 2) {
      warnings.push({ source, reason: `Only ${choiceCols.length} choice(s) detected (minimum 2) — row skipped.`, severity: "critical" });
      return;
    }
    const choices: Record<string, string> = {};
    choiceCols.forEach((text, i) => { choices[LETTERS[i]] = text; });
    questions.push({ prompt, choices, correctChoice: null });
  });

  return { questions, warnings };
}

// ── Text (PDF) ───────────────────────────────────────────────────────────────

const QUESTION_RE = /^(\d+)[.)]\s*(.*)/;
// Matches: A. | A) | (A) | a. | a) | (a)
const CHOICE_RE = /^(?:\(([A-Za-z])\)|([A-Za-z])[.)]\s*)(.*)/;

function expandInlineChoices(line: string): string[] {
  // Split "A. foo   B. bar   C. baz" into ["A. foo", "B. bar", "C. baz"]
  // Splits on 2+ whitespace before a choice pattern
  const parts = line.split(/(?=\s{2,}(?:[A-Za-z][.)]\s|\([A-Za-z]\)))/);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

type Candidate = {
  prompt: string;
  choices: Record<string, string>;
  sourceNum: number | null;
};

export function parseText(text: string): ParseResult {
  const questions: ParsedQuestion[] = [];
  const warnings: ParseImportWarning[] = [];
  const candidates: Candidate[] = [];

  // State machine slots
  let promptParts: string[] = [];
  let choices: Record<string, string> = {};
  let currentChoiceKey: string | null = null;
  let currentChoiceParts: string[] = [];
  let sourceNum: number | null = null;
  let hasStarted = false;
  const seenSourceNums = new Set<number>();

  function flushChoice() {
    if (currentChoiceKey !== null) {
      choices[currentChoiceKey] = currentChoiceParts.join(" ").trim();
      currentChoiceKey = null;
      currentChoiceParts = [];
    }
  }

  function flushQuestion() {
    flushChoice();
    const prompt = promptParts.join(" ").trim();
    if (prompt || Object.keys(choices).length > 0) {
      candidates.push({ prompt, choices, sourceNum });
      if (sourceNum !== null) {
        if (seenSourceNums.has(sourceNum)) {
          warnings.push({
            source: `Question ${sourceNum}`,
            reason: `Number ${sourceNum} appears more than once in the source — both kept, numbered sequentially.`,
            severity: "warning",
          });
        }
        seenSourceNums.add(sourceNum);
      }
    }
    promptParts = [];
    choices = {};
    currentChoiceKey = null;
    currentChoiceParts = [];
    sourceNum = null;
  }

  const rawLines = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) { lines.push(""); continue; }
    // Expand inline choices if the line starts with a choice pattern
    if (CHOICE_RE.test(trimmed)) {
      lines.push(...expandInlineChoices(trimmed));
    } else {
      lines.push(trimmed);
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();

    const qMatch = QUESTION_RE.exec(trimmed);
    if (qMatch) {
      if (hasStarted) flushQuestion();
      sourceNum = parseInt(qMatch[1], 10);
      hasStarted = true;
      const rest = qMatch[2].trim();
      if (rest) promptParts.push(rest);
      continue;
    }

    const cMatch = CHOICE_RE.exec(trimmed);
    if (cMatch) {
      flushChoice();
      const key = (cMatch[1] ?? cMatch[2]).toUpperCase();
      const rest = cMatch[3].trim();
      currentChoiceKey = key;
      currentChoiceParts = rest ? [rest] : [];
      continue;
    }

    // Blank line — skip without flushing
    if (!trimmed) continue;

    // Continuation — append to whichever buffer is open
    if (currentChoiceKey !== null) {
      currentChoiceParts.push(trimmed);
    } else {
      promptParts.push(trimmed);
    }
  }

  if (hasStarted) flushQuestion();

  // Post-parsing validation
  candidates.forEach((c, i) => {
    const source = c.sourceNum != null ? `Question ${c.sourceNum}` : `Question ${i + 1}`;
    if (!c.prompt) {
      warnings.push({ source, reason: "Empty prompt — question skipped.", severity: "critical" });
      return;
    }
    if (Object.keys(c.choices).length < 2) {
      warnings.push({
        source,
        reason: `Only ${Object.keys(c.choices).length} choice(s) detected (minimum 2) — question skipped.`,
        severity: "critical",
      });
      return;
    }
    questions.push({ prompt: c.prompt, choices: c.choices, correctChoice: null });
  });

  return { questions, warnings };
}
```

- [ ] **Step 4: Run tests — all should pass**

```bash
npx vitest run src/lib/__tests__/import-questions-parser.test.ts
```

Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/import-questions-parser.ts src/lib/__tests__/import-questions-parser.test.ts
git commit -m "feat(parser): add import-questions-parser with text and CSV support"
```

---

## Task 4: Update Zod Schema + Questions Save Endpoint

**Files:**
- Modify: `src/lib/validation/exam.ts`
- Modify: `src/app/api/exams/[id]/questions/route.ts`

### Why this task comes before the import route

The import route calls the save endpoint indirectly (the modal does). The save endpoint must accept relaxed choices (some may be empty strings for 4-choice imports) and the new `choicesMeta` field before the modal is built.

- [ ] **Step 1: Relax the question schema in `src/lib/validation/exam.ts`**

Replace the existing `bulkQuestionsSchema` with:

```ts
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
    choicesMeta: z.string().optional(), // JSON: { choices: Record<string, string> }
  })).min(1).max(200),
});
```

Key changes: each `choice*` field drops `.min(1)` (now allows empty strings); `choicesMeta` is added as optional string.

- [ ] **Step 2: Add pre-transaction validation to `src/app/api/exams/[id]/questions/route.ts`**

After the `parsed.success` check and before the `prisma.$transaction`, add:

```ts
  // Pre-transaction validation: at least 2 non-empty choices, correctChoice in non-empty set
  const choiceKeys = ["choiceA", "choiceB", "choiceC", "choiceD", "choiceE"] as const;
  const choiceLetters: Record<typeof choiceKeys[number], string> = {
    choiceA: "A", choiceB: "B", choiceC: "C", choiceD: "D", choiceE: "E",
  };
  const invalidQuestions: number[] = [];
  for (const q of parsed.data.questions) {
    const nonEmpty = choiceKeys.filter((k) => q[k].trim().length > 0);
    if (nonEmpty.length < 2) {
      invalidQuestions.push(q.number);
      continue;
    }
    const nonEmptyLetters = nonEmpty.map((k) => choiceLetters[k]);
    if (!nonEmptyLetters.includes(q.correctChoice)) {
      invalidQuestions.push(q.number);
    }
  }
  if (invalidQuestions.length > 0) {
    return jsonError("Validation failed", 400, {
      message: `Questions with invalid choices or answer: ${invalidQuestions.join(", ")}`,
    });
  }
```

Also update the `prisma.question.createMany` data mapping to include `choicesMeta`:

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
      })),
    }),
```

- [ ] **Step 3: Verify existing tests still pass**

```bash
npx vitest run
```

Expected: All tests pass (schema relaxation is backwards-compatible — existing full A–E questions still pass).

- [ ] **Step 4: Commit**

```bash
git add src/lib/validation/exam.ts src/app/api/exams/[id]/questions/route.ts
git commit -m "feat(api): relax choice schema and add server-side commit validation for import"
```

---

## Task 5: Import API Route

**Files:**
- Create: `src/app/api/exams/[id]/import-questions/route.ts`

- [ ] **Step 1: Create the route**

`src/app/api/exams/[id]/import-questions/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { parseText, parseCsv, type ParseResult } from "@/lib/import-questions-parser";
import pdfParse from "pdf-parse";

export const runtime = "nodejs";

const ALLOWED_MIME = new Set([
  "text/csv",
  "application/csv",
  "text/plain",          // some browsers send CSV as text/plain
  "application/pdf",
  "application/x-pdf",
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_PDF_TEXT_LENGTH = 20;

function determineStatus(result: ParseResult): "success" | "partial_success" | "empty_result" {
  if (result.questions.length === 0) return "empty_result";
  if (result.warnings.some((w) => w.severity === "critical")) return "partial_success";
  return "success";
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status !== "DRAFT") return jsonError("Cannot import questions after publish", 409);

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const file = formData.get("file") as File | null;
  if (!file) return jsonError("No file provided", 400);

  if (file.size > MAX_FILE_BYTES) return jsonError("File exceeds 5 MB limit.", 413);

  const mime = file.type.toLowerCase().split(";")[0].trim();
  if (!ALLOWED_MIME.has(mime)) {
    return jsonError("Only PDF and CSV files are supported.", 415);
  }

  const isPdf = mime === "application/pdf" || mime === "application/x-pdf";

  let result: ParseResult;

  if (isPdf) {
    const buffer = Buffer.from(await file.arrayBuffer());
    let pdfText: string;
    try {
      const data = await pdfParse(buffer);
      pdfText = data.text;
    } catch {
      return jsonError("Could not read the PDF. The file may be corrupted.", 500);
    }

    if (pdfText.trim().length < MIN_PDF_TEXT_LENGTH) {
      return jsonError(
        "This PDF appears to be scanned. Please use a digitally-created PDF or CSV.",
        422
      );
    }
    result = parseText(pdfText);
  } else {
    // CSV / text/plain
    const text = await file.text();
    result = parseCsv(text);
  }

  return NextResponse.json({
    status: determineStatus(result),
    questions: result.questions,
    warnings: result.warnings,
  });
}
```

- [ ] **Step 2: Verify the route compiles**

```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/exams/[id]/import-questions/route.ts
git commit -m "feat(api): add import-questions route for PDF and CSV parsing"
```

---

## Task 6: ImportQuestionsModal Component

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx`

- [ ] **Step 1: Create the modal**

`src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx`:

```tsx
"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

// ── Types ─────────────────────────────────────────────────────────────────────

type ParsedQuestion = {
  prompt: string;
  choices: Record<string, string>;
  correctChoice: string | null;
};

type ImportWarning = {
  source: string;
  reason: string;
  severity: "info" | "warning" | "critical";
};

type ImportResponse = {
  status: "success" | "partial_success" | "empty_result";
  questions: ParsedQuestion[];
  warnings: ImportWarning[];
};

// Row in the editable preview
type PreviewRow = {
  id: string;          // client-only key
  prompt: string;
  choices: { key: string; text: string }[];
  correctChoice: string | null;
};

type MergeMode = "replace" | "append";

// Minimal shape of existing questions needed for append merge
type ExistingQ = {
  number: number;
  prompt: string;
  choiceA: string; choiceB: string; choiceC: string;
  choiceD: string; choiceE: string;
  correctChoice: string;
  topic: string;
  choicesMeta?: string;
};

interface Props {
  examId: string;
  existingRows: ExistingQ[];
  totalItems: number;
  onClose: () => void;
  onComplete: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).slice(2);
}

function parsedToPreview(q: ParsedQuestion): PreviewRow {
  const choices = Object.entries(q.choices).map(([key, text]) => ({ key, text }));
  return { id: uid(), prompt: q.prompt, choices, correctChoice: q.correctChoice };
}

function nextChoiceKey(existing: { key: string }[]): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const used = new Set(existing.map((c) => c.key.toUpperCase()));
  for (const l of letters) { if (!used.has(l)) return l; }
  return `Z${existing.length}`;
}

function previewRowToSavePayload(row: PreviewRow, number: number) {
  const choiceMap: Record<string, string> = {};
  row.choices.forEach(({ key, text }) => { choiceMap[key.toUpperCase()] = text; });

  // Default correctChoice to first choice key if null
  const correctChoice = (row.correctChoice ?? row.choices[0]?.key ?? "A").toUpperCase();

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
  };
}

// ── Validation ────────────────────────────────────────────────────────────────

type BlockingIssue = { rowId: string; label: string; type: "empty_prompt" | "too_few_choices" };

function validatePreview(rows: PreviewRow[]): {
  blocking: BlockingIssue[];
  noAnswerCount: number;
} {
  const blocking: BlockingIssue[] = [];
  let noAnswerCount = 0;

  rows.forEach((r, i) => {
    const label = `Question ${i + 1}`;
    if (!r.prompt.trim()) blocking.push({ rowId: r.id, label, type: "empty_prompt" });
    else if (r.choices.filter((c) => c.text.trim()).length < 2) {
      blocking.push({ rowId: r.id, label, type: "too_few_choices" });
    }
    if (!r.correctChoice) noAnswerCount++;
  });

  return { blocking, noAnswerCount };
}

// ── Component ─────────────────────────────────────────────────────────────────

type Phase = "upload" | "preview";

export function ImportQuestionsModal({ examId, existingRows, totalItems, onClose, onComplete }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("upload");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ImportWarning[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [mergeMode, setMergeMode] = useState<MergeMode>("replace");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);

  // ── Upload & parse ─────────────────────────────────────────────────────────

  async function handleParse() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    setParseError(null);
    setParsing(true);

    const form = new FormData();
    form.append("file", file);

    const res = await fetch(`/api/exams/${examId}/import-questions`, {
      method: "POST",
      body: form,
    });

    setParsing(false);

    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setParseError(d.error ?? "Failed to parse file.");
      return;
    }

    const data: ImportResponse = await res.json();

    if (data.status === "empty_result") {
      setParseError("No questions could be detected. Check that the file follows the expected format.");
      return;
    }

    setWarnings(data.warnings);
    setPreviewRows(data.questions.map(parsedToPreview));
    setPhase("preview");
  }

  // ── Preview row editors ────────────────────────────────────────────────────

  function updatePrompt(id: string, prompt: string) {
    setPreviewRows((rs) => rs.map((r) => r.id === id ? { ...r, prompt } : r));
  }

  function updateChoiceText(id: string, key: string, text: string) {
    setPreviewRows((rs) => rs.map((r) =>
      r.id !== id ? r : { ...r, choices: r.choices.map((c) => c.key === key ? { ...c, text } : c) }
    ));
  }

  function addChoice(id: string) {
    setPreviewRows((rs) => rs.map((r) => {
      if (r.id !== id) return r;
      const key = nextChoiceKey(r.choices);
      return { ...r, choices: [...r.choices, { key, text: "" }] };
    }));
  }

  function removeChoice(id: string, key: string) {
    setPreviewRows((rs) => rs.map((r) => {
      if (r.id !== id) return r;
      const choices = r.choices.filter((c) => c.key !== key);
      const correctChoice = r.correctChoice === key ? (choices[0]?.key ?? null) : r.correctChoice;
      return { ...r, choices, correctChoice };
    }));
  }

  function setCorrectChoice(id: string, key: string) {
    setPreviewRows((rs) => rs.map((r) => r.id === id ? { ...r, correctChoice: key } : r));
  }

  function removeRow(id: string) {
    setPreviewRows((rs) => rs.filter((r) => r.id !== id));
  }

  // ── Commit ─────────────────────────────────────────────────────────────────

  async function handleCommit() {
    setSaveError(null);
    setSaving(true);

    let questionsToSave: ReturnType<typeof previewRowToSavePayload>[];

    if (mergeMode === "replace") {
      questionsToSave = previewRows.map((r, i) => previewRowToSavePayload(r, i + 1));
    } else {
      // Append: preserve all existing rows, add imported after last number
      const lastNum = existingRows.reduce((max, r) => Math.max(max, r.number), 0);
      const existingPayload = existingRows.map((r) => ({
        number: r.number,
        prompt: r.prompt,
        choiceA: r.choiceA, choiceB: r.choiceB, choiceC: r.choiceC,
        choiceD: r.choiceD, choiceE: r.choiceE,
        correctChoice: r.correctChoice,
        choicesMeta: r.choicesMeta,
      }));
      const importedPayload = previewRows.map((r, i) => previewRowToSavePayload(r, lastNum + i + 1));
      questionsToSave = [...existingPayload, ...importedPayload];
    }

    const res = await fetch(`/api/exams/${examId}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions: questionsToSave }),
    });

    setSaving(false);

    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setSaveError(d.error ?? "Failed to save questions.");
      return;
    }

    onComplete();
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const { blocking, noAnswerCount } = validatePreview(previewRows);
  const criticalWarnings = warnings.filter((w) => w.severity === "critical");
  const importCount = mergeMode === "replace"
    ? previewRows.length
    : existingRows.length + previewRows.length;
  const exceedsTotal = importCount > totalItems;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Import Questions</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {phase === "upload" ? "Upload a PDF or CSV file to extract questions" : `${previewRows.length} question(s) extracted`}
            </p>
          </div>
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          {/* ── Phase 1: Upload ── */}
          {phase === "upload" && (
            <div className="space-y-4">
              <div
                className="border-2 border-dashed border-slate-200 dark:border-zinc-600 rounded-xl p-8 text-center cursor-pointer hover:border-brand-400 transition-colors"
                onClick={() => fileRef.current?.click()}
              >
                <svg className="w-8 h-8 mx-auto text-slate-300 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <p className="text-sm text-slate-500">Click to select a file</p>
                <p className="text-xs text-slate-400 mt-1">PDF (digital, not scanned) or CSV · Max 5 MB</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.csv,text/csv,application/pdf"
                  className="hidden"
                  onChange={() => { setParseError(null); }}
                />
              </div>
              {fileRef.current?.files?.[0] && (
                <p className="text-xs text-slate-500 text-center">{fileRef.current.files[0].name}</p>
              )}
              {parseError && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{parseError}</p>
              )}
            </div>
          )}

          {/* ── Phase 2: Preview ── */}
          {phase === "preview" && (
            <div className="space-y-3">
              {/* Skipped entries */}
              {criticalWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setShowSkipped((v) => !v)}
                    className="flex items-center gap-2 w-full text-left text-xs font-medium text-amber-800"
                  >
                    <span>{criticalWarnings.length} skipped entr{criticalWarnings.length === 1 ? "y" : "ies"} (failed validation)</span>
                    <span className="ml-auto">{showSkipped ? "▲" : "▼"}</span>
                  </button>
                  {showSkipped && (
                    <ul className="mt-2 space-y-1">
                      {criticalWarnings.map((w, i) => (
                        <li key={i} className="text-xs text-amber-700">
                          <span className="font-medium">{w.source}:</span> {w.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Per-row warnings */}
              {warnings.filter((w) => w.severity === "warning").map((w, i) => (
                <p key={i} className="text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
                  <span className="font-medium">{w.source}:</span> {w.reason}
                </p>
              ))}

              {/* Preview rows */}
              {previewRows.map((row, rowIdx) => {
                const hasBlockingIssue = blocking.some((b) => b.rowId === row.id);
                return (
                  <div
                    key={row.id}
                    className={`rounded-xl border p-4 space-y-3 ${hasBlockingIssue ? "border-red-200 bg-red-50" : "border-slate-100 bg-white dark:bg-zinc-800"}`}
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-xs font-mono text-slate-400 pt-1.5 shrink-0">{rowIdx + 1}.</span>
                      <input
                        type="text"
                        value={row.prompt}
                        onChange={(e) => updatePrompt(row.id, e.target.value)}
                        placeholder="Question prompt…"
                        className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 text-slate-800 dark:text-zinc-100 placeholder:text-slate-300"
                      />
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        className="text-slate-300 hover:text-red-500 transition-colors shrink-0"
                        aria-label="Remove question"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    <div className="space-y-1.5 pl-5">
                      {row.choices.map((c) => {
                        const isCorrect = row.correctChoice === c.key;
                        return (
                          <div key={c.key} className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${isCorrect ? "border-green-200 bg-green-50" : "border-slate-100"}`}>
                            <button
                              type="button"
                              onClick={() => setCorrectChoice(row.id, c.key)}
                              title="Set as correct answer"
                              className={`flex items-center justify-center w-5 h-5 rounded text-[11px] font-bold shrink-0 transition-colors ${isCorrect ? "bg-green-500 text-white" : "bg-slate-100 text-slate-400 hover:bg-slate-200"}`}
                            >
                              {c.key}
                            </button>
                            <input
                              type="text"
                              value={c.text}
                              onChange={(e) => updateChoiceText(row.id, c.key, e.target.value)}
                              placeholder={`Choice ${c.key}…`}
                              className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 text-slate-800 dark:text-zinc-100 placeholder:text-slate-300"
                            />
                            <button
                              type="button"
                              onClick={() => removeChoice(row.id, c.key)}
                              className="text-slate-200 hover:text-red-400 transition-colors"
                              aria-label={`Remove choice ${c.key}`}
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => addChoice(row.id)}
                        className="text-xs text-slate-400 hover:text-brand-600 transition-colors flex items-center gap-1"
                      >
                        <span>+</span> Add choice
                      </button>
                    </div>

                    {hasBlockingIssue && (
                      <p className="text-xs text-red-600 pl-5">
                        {blocking.find((b) => b.rowId === row.id)?.type === "empty_prompt"
                          ? "Prompt is required."
                          : "At least 2 choices are required."}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-slate-100 dark:border-zinc-700 px-5 py-4 space-y-3">
          {phase === "upload" && (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button onClick={handleParse} disabled={parsing}>
                {parsing ? "Parsing…" : "Parse file"}
              </Button>
            </div>
          )}

          {phase === "preview" && (
            <>
              {/* Merge mode */}
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="merge"
                    checked={mergeMode === "replace"}
                    onChange={() => setMergeMode("replace")}
                    className="accent-brand-600"
                  />
                  <span className="text-slate-700 dark:text-zinc-200">Replace all questions</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="merge"
                    checked={mergeMode === "append"}
                    onChange={() => setMergeMode("append")}
                    className="accent-brand-600"
                  />
                  <span className="text-slate-700 dark:text-zinc-200">Append after existing questions</span>
                </label>
              </div>

              {/* Validation summary */}
              {exceedsTotal && (
                <p className="text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
                  This will result in {importCount} questions, which exceeds the exam&apos;s item count ({totalItems}).
                </p>
              )}
              {noAnswerCount > 0 && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {noAnswerCount} question{noAnswerCount > 1 ? "s have" : " has"} no correct answer selected. You can set them in the editor after import.
                </p>
              )}
              {blocking.length > 0 && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {blocking.length} question{blocking.length > 1 ? "s have" : " has"} errors that must be fixed before importing.
                </p>
              )}
              {saveError && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{saveError}</p>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => { setPhase("upload"); setPreviewRows([]); setWarnings([]); }}>
                  Back
                </Button>
                <Button
                  onClick={handleCommit}
                  disabled={saving || blocking.length > 0 || previewRows.length === 0}
                >
                  {saving ? "Importing…" : `Import ${previewRows.length} question${previewRows.length !== 1 ? "s" : ""}`}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compilation**

```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/(faculty)/faculty/exams/[examId]/questions/ImportQuestionsModal.tsx
git commit -m "feat(ui): add ImportQuestionsModal with 3-phase upload, preview, and commit"
```

---

## Task 7: Wire Modal into QuestionsEditor

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

- [ ] **Step 1: Add the import and state**

At the top of `QuestionsEditor.tsx`, add the import:

```ts
import { ImportQuestionsModal } from "./ImportQuestionsModal";
```

Inside the `QuestionsEditor` function body, after the existing state declarations, add:

```ts
const [importOpen, setImportOpen] = useState(false);
```

- [ ] **Step 2: Add the "Import from File" button to the toolbar**

In the toolbar `div` where the existing buttons live (the `div` containing `Button` elements in the `!readOnly` block), add the import button **before** the "Save all questions" button:

```tsx
<Button variant="ghost" size="sm" onClick={() => setImportOpen(true)}>
  <svg className="w-3.5 h-3.5 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
  </svg>
  Import from File
</Button>
```

- [ ] **Step 3: Render the modal**

At the very end of the `QuestionsEditor` return statement, just before the closing `</div>`, add:

```tsx
{importOpen && !readOnly && (
  <ImportQuestionsModal
    examId={examId}
    existingRows={rows}
    totalItems={totalItems}
    onClose={() => setImportOpen(false)}
    onComplete={() => { setImportOpen(false); router.refresh(); }}
  />
)}
```

- [ ] **Step 4: Fix the `rows` type mismatch**

`ImportQuestionsModal` expects `existingRows: ExistingQ[]` which matches the `Q` type in `QuestionsEditor` (both have `number`, `prompt`, `choiceA–E`, `correctChoice`, `topic`). The only difference is `choicesMeta` — add it to `Q` in `QuestionsEditor` so the type is compatible:

In `QuestionsEditor.tsx`, update the `Q` type definition:

```ts
type Q = {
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
};
```

And update `blankQuestion` to include the field:

```ts
function blankQuestion(n: number): Q {
  return {
    number: n, prompt: "",
    choiceA: "", choiceB: "", choiceC: "", choiceD: "", choiceE: "",
    correctChoice: "A", topic: "", choicesMeta: undefined,
  };
}
```

- [ ] **Step 5: Verify TypeScript**

```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 6: Run all tests**

```bash
npx vitest run
```

Expected: All tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx
git commit -m "feat(ui): wire ImportQuestionsModal into QuestionsEditor toolbar"
```

---

## Self-Review Checklist

| Spec requirement | Covered by |
|---|---|
| Upload interface (PDF / CSV) | Task 5 (route), Task 6 (modal Phase 1) |
| PDF text extraction with scanned-PDF rejection | Task 5 |
| CSV direct parsing | Task 3 (`parseCsv`) |
| OCR noise / continuation handling | Task 3 (state machine continuation rule) |
| Detect question numbering | Task 3 (`QUESTION_RE`) |
| Group choices under correct question | Task 3 (state machine) |
| Variable choice count (A–D, A–E, A–C…) | Task 3 (no upper bound) |
| Mixed label formats (A. / A) / (A)) | Task 3 (`CHOICE_RE`) |
| Multi-line questions | Task 3 (continuation lines) |
| Preview extracted questions before saving | Task 6 (Phase 2) |
| Inline-editable preview | Task 6 (prompt, choices, correct answer all editable) |
| Add / remove choices in preview | Task 6 (`addChoice`, `removeChoice`) |
| User chooses replace vs append | Task 6 (Phase 3 radio) |
| Append = after last existing number | Task 6 (`handleCommit` append branch) |
| Partial success response | Task 5 (`determineStatus`) |
| Warning severities (info / warning / critical) | Task 3 (parser), Task 5 (route), Task 6 (UI) |
| Skipped entries panel | Task 6 (critical warnings collapsible) |
| Pre-commit client validation (blocking) | Task 6 (`validatePreview`) |
| Pre-commit server validation (bypass-proof) | Task 4 (questions route) |
| `choicesMeta` DB column | Task 2 (migration) |
| `choicesMeta` persisted on save | Task 4 (schema + route mapping) |
| Auth guard (FACULTY + ownership) | Task 5 |
| Import button hidden when readOnly | Task 7 (`!readOnly` condition) |
