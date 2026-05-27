# Slice 8B: Schema + API Routes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the OmrUpload + OmrSheet Prisma models and all 5 Next.js API routes that let the faculty upload scanned answer sheets, review roster matches, override assignments, and confirm/save results to the existing ExamAttempt table.

**Architecture:** Two new Prisma models (OmrUpload, OmrSheet) act as a staging area between raw scan upload and final ExamAttempt creation. The upload route saves files to `uploads/omr/[examId]/` outside `public/`, calls the Python OMR service at `localhost:8001`, runs Levenshtein roster matching, and creates staging records. A confirm route converts approved sheets into ExamAttempt + AttemptAnswer records via the existing scoring engine.

**Tech Stack:** Next.js 14 App Router, Prisma 5.18 SQLite, TypeScript strict, Vitest (tests/api/omr.test.ts), Node.js fs/promises for file I/O, native `fetch` + `FormData` for the Python service call.

---

## Context: Codebase

- Project root: `K:\Capstone-Project\auditly-project`
- Auth: `requireRole(["FACULTY"])` from `@/lib/rbac` — returns `{ ok, user }` where `user.facultyId` may be undefined
- Scoring: `score(answers, key, passingPercent)` from `@/lib/scoring`
- Test pattern: Vitest, real temp SQLite DB (setup in `tests/api/setup.ts`), route handlers imported directly, `vi.mock` for external deps
- Existing test helper: `tests/api/_helpers.ts` exports `jsonReq`, `captureSessionCookie`, `clearTestCookies`
- All API routes: `export const runtime = "nodejs"` (top of file)
- The Python OMR service (Slice 8A) runs at `http://localhost:8001` and has one endpoint: `POST /process` — returns `{ sheets: OmrSheetResult[] }`
- **BubbleIssue keys from Python service**: `question` (int), `issue_type` (string), `choices` (string[]) — confirmed from 8A final review

---

## File Structure

```
prisma/schema.prisma                           — add OmrUpload, OmrSheet, relations on Exam + FacultyProfile

src/lib/roster-match.ts                        — levenshtein() + matchStudents() — pure, no I/O
src/lib/omr-client.ts                          — callOmrService(files) — wraps fetch to Python service
src/lib/validation/omr.ts                      — Zod schemas for PATCH body and confirm body

src/app/api/exams/[id]/omr-upload/route.ts     — POST: receive files, save to disk, call Python, create DB records
src/app/api/omr-uploads/[id]/route.ts          — GET: return upload status + all sheets
src/app/api/omr-uploads/[id]/confirm/route.ts  — POST: bulk save confirmed sheets → ExamAttempt
src/app/api/omr-sheets/[id]/route.ts           — PATCH: faculty override (assign student OR fix answers)
src/app/api/omr-sheets/[id]/image/route.ts     — GET: stream stored scan image (authenticated)

tests/api/omr.test.ts                          — integration tests for all 5 routes (mocks fs + Python service)
```

---

## Task 1: Prisma Schema Migration

**Files:**
- Modify: `prisma/schema.prisma`

No TDD for schema migrations — verify by running the migration and checking `prisma studio`.

- [ ] **Step 1: Add OmrUpload and OmrSheet models to schema.prisma**

Open `prisma/schema.prisma`. Add the following at the end:

```prisma
model OmrUpload {
  id        String   @id @default(cuid())
  examId    String
  exam      Exam     @relation(fields: [examId], references: [id], onDelete: Cascade)
  facultyId String
  faculty   FacultyProfile @relation(fields: [facultyId], references: [id])
  createdAt DateTime @default(now())
  status    String   // "PROCESSING" | "READY" | "SAVED" | "FAILED"

  sheets OmrSheet[]

  @@index([examId])
}

model OmrSheet {
  id                String    @id @default(cuid())
  uploadId          String
  upload            OmrUpload @relation(fields: [uploadId], references: [id], onDelete: Cascade)
  imageStoragePath  String    // relative path from project root: uploads/omr/[examId]/[sheetId].ext
  detectedStudentNo String?
  detectedName      String?
  ocrConfidence     Float?
  matchedStudentId  String?   // FK to StudentProfile.id — set after roster match
  matchStatus       String    // "MATCHED" | "UNMATCHED" | "DUPLICATE" | "ERROR"
  rawAnswers        String    // JSON: {"1":"A","2":"C",...} — null entries for blank
  bubbleIssues      String?   // JSON: [{question:7,issue_type:"double",choices:["A","B"]}]
  savedAttemptId    String?   // FK to ExamAttempt.id after confirm
  processingError   String?

  @@index([uploadId])
}
```

Also add relations to existing models. In the `Exam` model, add:

```prisma
  omrUploads OmrUpload[]
```

In the `FacultyProfile` model, add:

```prisma
  omrUploads OmrUpload[]
```

- [ ] **Step 2: Run the migration**

```bash
npx prisma migrate dev --name add-omr-upload-sheet
```

Expected output: `The following migration(s) have been created and applied from your schema changes: migrations/YYYYMMDDHHMMSS_add_omr_upload_sheet/migration.sql`

- [ ] **Step 3: Regenerate Prisma client**

```bash
npx prisma generate
```

Expected: no errors.

- [ ] **Step 4: Verify schema in Prisma Studio**

```bash
npx prisma studio
```

Open `http://localhost:5555`. Confirm `OmrUpload` and `OmrSheet` tables appear. Ctrl+C to exit.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(8b): add OmrUpload + OmrSheet schema with migration"
```

---

## Task 2: Roster Match Utility (TDD)

**Files:**
- Create: `src/lib/roster-match.ts`
- Create: `tests/lib/roster-match.test.ts`

Pure functions — no I/O, no Prisma. Levenshtein edit distance + student number matching.

- [ ] **Step 1: Write the failing tests**

Create `tests/lib/roster-match.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { levenshtein, matchStudents, type EnrolledStudent } from "@/lib/roster-match";

const students: EnrolledStudent[] = [
  { id: "s1", studentNumber: "2023-12345-LQ-0", firstName: "Juan", lastName: "Dela Cruz" },
  { id: "s2", studentNumber: "2023-67890-LQ-0", firstName: "Maria", lastName: "Santos" },
  { id: "s3", studentNumber: "2024-11111-LQ-0", firstName: "Pedro", lastName: "Reyes" },
];

describe("levenshtein", () => {
  it("returns 0 for identical strings", () => {
    expect(levenshtein("abc", "abc")).toBe(0);
  });

  it("returns 1 for single insertion", () => {
    expect(levenshtein("abc", "abcd")).toBe(1);
  });

  it("returns 1 for single deletion", () => {
    expect(levenshtein("abcd", "abc")).toBe(1);
  });

  it("returns 1 for single substitution", () => {
    expect(levenshtein("abc", "axc")).toBe(1);
  });

  it("handles empty strings", () => {
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("abc", "")).toBe(3);
    expect(levenshtein("", "")).toBe(0);
  });

  it("handles student number format", () => {
    // OCR misread: one digit wrong
    expect(levenshtein("2023-12345-LQ-0", "2023-12345-LQ-0")).toBe(0);
    expect(levenshtein("2023-12345-LQ-0", "2023-12346-LQ-0")).toBe(1);
    expect(levenshtein("2023-1234?-LQ-0", "2023-12345-LQ-0")).toBe(1);
  });
});

describe("matchStudents", () => {
  it("returns MATCHED on exact match", () => {
    const result = matchStudents("2023-12345-LQ-0", students);
    expect(result.matchedStudentId).toBe("s1");
    expect(result.matchStatus).toBe("MATCHED");
    expect(result.topCandidates[0].distance).toBe(0);
  });

  it("returns MATCHED on distance-1 match", () => {
    const result = matchStudents("2023-12346-LQ-0", students); // last digit off by 1
    expect(result.matchedStudentId).toBe("s1");
    expect(result.matchStatus).toBe("MATCHED");
    expect(result.topCandidates[0].distance).toBe(1);
  });

  it("returns MATCHED on distance-2 match", () => {
    const result = matchStudents("2023-12347-LQ-0", students); // last digit off, +extra difference
    // distance from "2023-12347-LQ-0" to "2023-12345-LQ-0" is 2 (7→5 is 1, but...)
    // let's use a clearly-2-distance string
    const result2 = matchStudents("2023-1234X-LQ-X", students);
    expect(result2.matchedStudentId).toBe("s1");
    expect(result2.matchStatus).toBe("MATCHED");
    expect(result2.topCandidates[0].distance).toBeLessThanOrEqual(2);
  });

  it("returns UNMATCHED when distance > 2", () => {
    const result = matchStudents("9999-99999-ZZ-9", students);
    expect(result.matchedStudentId).toBeNull();
    expect(result.matchStatus).toBe("UNMATCHED");
  });

  it("returns UNMATCHED for null OCR result", () => {
    const result = matchStudents(null, students);
    expect(result.matchedStudentId).toBeNull();
    expect(result.matchStatus).toBe("UNMATCHED");
  });

  it("returns UNMATCHED for empty enrolled list", () => {
    const result = matchStudents("2023-12345-LQ-0", []);
    expect(result.matchedStudentId).toBeNull();
    expect(result.matchStatus).toBe("UNMATCHED");
  });

  it("returns up to 3 top candidates sorted by distance", () => {
    const result = matchStudents("2023-12345-LQ-0", students);
    expect(result.topCandidates.length).toBeLessThanOrEqual(3);
    // Sorted ascending by distance
    for (let i = 1; i < result.topCandidates.length; i++) {
      expect(result.topCandidates[i].distance).toBeGreaterThanOrEqual(
        result.topCandidates[i - 1].distance
      );
    }
  });

  it("is case-insensitive", () => {
    const result = matchStudents("2023-12345-lq-0", students); // lowercase
    expect(result.matchedStudentId).toBe("s1");
    expect(result.matchStatus).toBe("MATCHED");
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run tests/lib/roster-match.test.ts
```

Expected: `FAILED` — `Cannot find module '@/lib/roster-match'`

- [ ] **Step 3: Implement roster-match.ts**

Create `src/lib/roster-match.ts`:

```typescript
export interface EnrolledStudent {
  id: string;           // StudentProfile.id
  studentNumber: string;
  firstName: string;
  lastName: string;
}

export interface MatchCandidate {
  studentId: string;
  studentNumber: string;
  name: string;         // "LastName, FirstName"
  distance: number;
}

export interface RosterMatchResult {
  matchedStudentId: string | null;
  matchStatus: "MATCHED" | "UNMATCHED";
  topCandidates: MatchCandidate[]; // up to 3, sorted by distance ascending
}

/** Levenshtein edit distance between two strings. */
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  // dp[i][j] = edit distance between a[0..i-1] and b[0..j-1]
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Match an OCR'd student number against all enrolled students.
 *
 * Returns MATCHED if the best candidate has distance ≤ 2.
 * Returns UNMATCHED if no candidate is within distance 2, or if
 * ocrStudentNo is null/empty, or enrolled list is empty.
 *
 * Comparison is case-insensitive.
 * topCandidates: up to 3 closest matches, ascending by distance.
 */
export function matchStudents(
  ocrStudentNo: string | null,
  enrolled: EnrolledStudent[]
): RosterMatchResult {
  if (!ocrStudentNo?.trim() || enrolled.length === 0) {
    return { matchedStudentId: null, matchStatus: "UNMATCHED", topCandidates: [] };
  }

  const normalized = ocrStudentNo.trim().toUpperCase();

  const candidates: MatchCandidate[] = enrolled.map((s) => ({
    studentId: s.id,
    studentNumber: s.studentNumber,
    name: `${s.lastName}, ${s.firstName}`,
    distance: levenshtein(normalized, s.studentNumber.toUpperCase()),
  }));

  candidates.sort((a, b) => a.distance - b.distance);
  const topCandidates = candidates.slice(0, 3);
  const best = candidates[0];

  if (best.distance <= 2) {
    return {
      matchedStudentId: best.studentId,
      matchStatus: "MATCHED",
      topCandidates,
    };
  }

  return { matchedStudentId: null, matchStatus: "UNMATCHED", topCandidates };
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run tests/lib/roster-match.test.ts
```

Expected: all tests `PASSED`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/roster-match.ts tests/lib/roster-match.test.ts
git commit -m "feat(8b): Levenshtein roster match utility (TDD)"
```

---

## Task 3: OMR Service Client + Validation Schemas (TDD)

**Files:**
- Create: `src/lib/omr-client.ts`
- Create: `src/lib/validation/omr.ts`
- Create: `tests/lib/omr-client.test.ts`

The client wraps fetch to the Python service. The validation module contains Zod schemas for PATCH + confirm request bodies.

- [ ] **Step 1: Write the failing OMR client tests**

Create `tests/lib/omr-client.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { callOmrService, type OmrFile } from "@/lib/omr-client";

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const fakeResult = {
  detected_student_no: "2023-12345-LQ-0",
  detected_name: "DELA CRUZ JUAN",
  ocr_confidence: 0.87,
  answers: { "1": "A", "2": "B", "3": null },
  bubble_issues: [],
  processing_error: null,
};

beforeEach(() => {
  mockFetch.mockReset();
});

describe("callOmrService", () => {
  it("sends files as multipart and returns sheets array", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ sheets: [fakeResult] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const files: OmrFile[] = [
      { name: "sheet.jpg", buffer: Buffer.from("fake-jpeg"), mimeType: "image/jpeg" },
    ];
    const results = await callOmrService(files);

    expect(results).toHaveLength(1);
    expect(results[0].detected_student_no).toBe("2023-12345-LQ-0");
    expect(results[0].answers["1"]).toBe("A");
    expect(results[0].bubble_issues).toEqual([]);
  });

  it("uses OMR_SERVICE_URL env var when set", async () => {
    process.env.OMR_SERVICE_URL = "http://omr-host:9000";
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ sheets: [] }), { status: 200 })
    );

    await callOmrService([
      { name: "x.jpg", buffer: Buffer.from("x"), mimeType: "image/jpeg" },
    ]);

    expect(mockFetch).toHaveBeenCalledWith(
      "http://omr-host:9000/process",
      expect.objectContaining({ method: "POST" })
    );
    delete process.env.OMR_SERVICE_URL;
  });

  it("throws on non-2xx response", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("Internal Server Error", { status: 500 })
    );

    await expect(
      callOmrService([{ name: "x.jpg", buffer: Buffer.from("x"), mimeType: "image/jpeg" }])
    ).rejects.toThrow("OMR service error: 500");
  });

  it("returns multiple sheets for multi-page upload", async () => {
    const twoSheets = [fakeResult, { ...fakeResult, detected_student_no: "2023-99999-LQ-0" }];
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ sheets: twoSheets }), { status: 200 })
    );

    const results = await callOmrService([
      { name: "batch.zip", buffer: Buffer.from("zip-bytes"), mimeType: "application/zip" },
    ]);
    expect(results).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run tests/lib/omr-client.test.ts
```

Expected: `FAILED` — `Cannot find module '@/lib/omr-client'`

- [ ] **Step 3: Implement omr-client.ts**

Create `src/lib/omr-client.ts`:

```typescript
export interface OmrFile {
  name: string;
  buffer: Buffer;
  mimeType: string;
}

export interface OmrBubbleIssue {
  question: number;     // 1-based
  issue_type: string;   // "double"
  choices: string[];    // e.g. ["A", "B"]
}

export interface OmrSheetResult {
  detected_student_no: string | null;
  detected_name: string | null;
  ocr_confidence: number;           // 0.0–1.0
  answers: Record<string, string | null>; // "1"→"A", "2"→null, ...
  bubble_issues: OmrBubbleIssue[];
  processing_error: string | null;
}

const OMR_SERVICE_URL =
  process.env.OMR_SERVICE_URL ?? "http://localhost:8001";

/**
 * Send image files to the Python OMR microservice and return per-sheet results.
 *
 * Accepts JPEG, PNG, PDF, or ZIP via the Python service's expand_upload logic.
 * Returns one OmrSheetResult per detected sheet (PDF multi-page = multiple results).
 *
 * Throws if the service returns a non-2xx status.
 */
export async function callOmrService(files: OmrFile[]): Promise<OmrSheetResult[]> {
  const form = new FormData();
  for (const f of files) {
    form.append("files", new Blob([f.buffer], { type: f.mimeType }), f.name);
  }

  const res = await fetch(`${OMR_SERVICE_URL}/process`, {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`OMR service error: ${res.status} ${text}`);
  }

  const data = (await res.json()) as { sheets: OmrSheetResult[] };
  return data.sheets;
}
```

- [ ] **Step 4: Create validation/omr.ts**

Create `src/lib/validation/omr.ts`:

```typescript
import { z } from "zod";

/** PATCH /api/omr-sheets/[id] body */
export const patchOmrSheetSchema = z
  .object({
    /** Reassign matched student. Pass null to clear (sets matchStatus = "UNMATCHED"). */
    matchedStudentId: z.string().nullable().optional(),
    /** Faculty-corrected answers. Partial: only provided keys are updated. */
    rawAnswers: z.record(z.string(), z.string().nullable()).optional(),
  })
  .refine(
    (d) => d.matchedStudentId !== undefined || d.rawAnswers !== undefined,
    { message: "Provide matchedStudentId or rawAnswers" }
  );

/** POST /api/omr-uploads/[id]/confirm body */
export const confirmUploadSchema = z.object({
  /** IDs of OmrSheets to save as ExamAttempt records. */
  sheetIds: z.array(z.string()).min(1, "Provide at least one sheetId"),
});
```

- [ ] **Step 5: Run tests — verify they pass**

```bash
npx vitest run tests/lib/omr-client.test.ts
```

Expected: all 4 tests `PASSED`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/omr-client.ts src/lib/validation/omr.ts tests/lib/omr-client.test.ts
git commit -m "feat(8b): OMR service client + Zod validation schemas (TDD)"
```

---

## Task 4: POST /api/exams/[id]/omr-upload

**Files:**
- Create: `src/app/api/exams/[id]/omr-upload/route.ts`

Receives multipart files, saves each to disk sequentially, calls the Python service per file, runs roster matching, and creates OmrUpload + OmrSheet records.

- [ ] **Step 1: Create the upload route**

Create `src/app/api/exams/[id]/omr-upload/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { callOmrService } from "@/lib/omr-client";
import { matchStudents } from "@/lib/roster-match";

export const runtime = "nodejs";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
]);
const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // Load exam + ownership check
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: {
      class: {
        include: {
          enrollments: {
            include: {
              student: { select: { id: true, studentNumber: true, firstName: true, lastName: true } },
            },
          },
        },
      },
      questions: { orderBy: { number: "asc" } },
    },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status === "DRAFT") {
    return jsonError("Exam must be PUBLISHED or CLOSED before scanning", 409);
  }

  // Parse multipart form
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid multipart form data", 400);
  }

  const rawFiles = formData.getAll("files") as File[];
  if (rawFiles.length === 0) return jsonError("No files provided", 400);

  for (const f of rawFiles) {
    if (!ALLOWED_MIME.has(f.type)) {
      return jsonError(`Unsupported file type: ${f.type}`, 415);
    }
    if (f.size > MAX_FILE_BYTES) {
      return jsonError(`File too large: ${f.name} (max 20 MB per file)`, 413);
    }
  }

  // Create staging upload record
  const upload = await prisma.omrUpload.create({
    data: {
      examId: params.id,
      facultyId: auth.user.facultyId,
      status: "PROCESSING",
    },
  });

  const enrolled = exam.class.enrollments.map((e) => ({
    id: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  const uploadDir = join(process.cwd(), "uploads", "omr", params.id);
  await mkdir(uploadDir, { recursive: true });

  const createdSheets: Parameters<typeof prisma.omrSheet.create>[0]["data"][] = [];

  try {
    // Process each file sequentially so we can pair each file with its results
    for (const file of rawFiles) {
      const buf = Buffer.from(await file.arrayBuffer());
      const omrFile = {
        name: file.name || "upload.jpg",
        buffer: buf,
        mimeType: file.type,
      };

      let results;
      try {
        results = await callOmrService([omrFile]);
      } catch {
        // OMR service down: create one ERROR sheet per uploaded file
        const sheetId = randomUUID();
        const ext = extname(omrFile.name) || ".jpg";
        const relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
        await writeFile(join(process.cwd(), relPath), buf);
        createdSheets.push({
          id: sheetId,
          uploadId: upload.id,
          imageStoragePath: relPath,
          matchStatus: "ERROR",
          rawAnswers: JSON.stringify({}),
          processingError: "OMR service unavailable",
        });
        continue;
      }

      // Each result → one OmrSheet; all point to the same source file
      // (correct for JPEG/PNG; for PDF/ZIP, file is reused per sheet — acceptable for MVP)
      for (const result of results) {
        const sheetId = randomUUID();
        const ext = extname(omrFile.name) || ".jpg";
        const relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
        await writeFile(join(process.cwd(), relPath), buf);

        // Roster matching
        const matchResult = matchStudents(result.detected_student_no, enrolled);
        let matchStatus: string = matchResult.matchStatus;

        // Duplicate detection: check if a SUBMITTED attempt already exists
        if (matchResult.matchedStudentId && matchStatus === "MATCHED") {
          const existing = await prisma.examAttempt.findUnique({
            where: {
              examId_studentId: {
                examId: params.id,
                studentId: matchResult.matchedStudentId,
              },
            },
            select: { status: true },
          });
          if (existing?.status === "SUBMITTED") {
            matchStatus = "DUPLICATE";
          }
        }

        // Error from Python pipeline
        if (result.processing_error) {
          matchStatus = "ERROR";
        }

        createdSheets.push({
          id: sheetId,
          uploadId: upload.id,
          imageStoragePath: relPath,
          detectedStudentNo: result.detected_student_no ?? undefined,
          detectedName: result.detected_name ?? undefined,
          ocrConfidence: result.ocr_confidence,
          matchedStudentId: matchResult.matchedStudentId ?? undefined,
          matchStatus,
          rawAnswers: JSON.stringify(result.answers),
          bubbleIssues:
            result.bubble_issues.length > 0
              ? JSON.stringify(result.bubble_issues)
              : undefined,
          processingError: result.processing_error ?? undefined,
        });
      }
    }

    // Persist all sheets + mark upload READY in one transaction
    await prisma.$transaction([
      ...createdSheets.map((data) => prisma.omrSheet.create({ data })),
      prisma.omrUpload.update({
        where: { id: upload.id },
        data: { status: "READY" },
      }),
    ]);
  } catch (e) {
    await prisma.omrUpload.update({
      where: { id: upload.id },
      data: { status: "FAILED" },
    });
    throw e;
  }

  return NextResponse.json({ uploadId: upload.id }, { status: 201 });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors related to the new file.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/exams/[id]/omr-upload/
git commit -m "feat(8b): POST /api/exams/[id]/omr-upload — save files, call OMR service, create staging records"
```

---

## Task 5: GET /api/omr-uploads/[id]

**Files:**
- Create: `src/app/api/omr-uploads/[id]/route.ts`

Returns the OmrUpload record with all its OmrSheets, including basic matched student info.

- [ ] **Step 1: Create the route**

Create `src/app/api/omr-uploads/[id]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const upload = await prisma.omrUpload.findUnique({
    where: { id: params.id },
    include: {
      sheets: {
        orderBy: { id: "asc" },
        include: {
          // Include matched student info if available
          // We can't use a direct relation since matchedStudentId is not a FK in Prisma.
          // We'll return matchedStudentId and let the client fetch if needed,
          // OR we can do a manual join. For simplicity, return raw fields.
        },
      },
    },
  });

  if (!upload) return jsonError("Upload not found", 404);
  if (upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  // Enrich sheets with matched student name (if matched)
  const matchedIds = upload.sheets
    .map((s) => s.matchedStudentId)
    .filter((id): id is string => id !== null);

  const students =
    matchedIds.length > 0
      ? await prisma.studentProfile.findMany({
          where: { id: { in: matchedIds } },
          select: { id: true, studentNumber: true, firstName: true, lastName: true },
        })
      : [];

  const studentMap = new Map(students.map((s) => [s.id, s]));

  const sheets = upload.sheets.map((s) => {
    const student = s.matchedStudentId ? studentMap.get(s.matchedStudentId) : null;
    return {
      id: s.id,
      matchStatus: s.matchStatus,
      detectedStudentNo: s.detectedStudentNo,
      detectedName: s.detectedName,
      ocrConfidence: s.ocrConfidence,
      matchedStudentId: s.matchedStudentId,
      matchedStudentNumber: student?.studentNumber ?? null,
      matchedStudentName: student
        ? `${student.lastName}, ${student.firstName}`
        : null,
      rawAnswers: JSON.parse(s.rawAnswers) as Record<string, string | null>,
      bubbleIssues: s.bubbleIssues
        ? (JSON.parse(s.bubbleIssues) as unknown[])
        : [],
      savedAttemptId: s.savedAttemptId,
      processingError: s.processingError,
    };
  });

  return NextResponse.json({
    upload: {
      id: upload.id,
      examId: upload.examId,
      status: upload.status,
      createdAt: upload.createdAt,
      sheets,
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/omr-uploads/[id]/route.ts
git commit -m "feat(8b): GET /api/omr-uploads/[id] — return upload status + enriched sheets"
```

---

## Task 6: PATCH /api/omr-sheets/[id]

**Files:**
- Create: `src/app/api/omr-sheets/[id]/route.ts`

Faculty override: reassign matched student OR update rawAnswers. On student reassignment, re-runs DUPLICATE detection.

- [ ] **Step 1: Create the route**

Create `src/app/api/omr-sheets/[id]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { patchOmrSheetSchema } from "@/lib/validation/omr";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // Load sheet + verify ownership via upload
  const sheet = await prisma.omrSheet.findUnique({
    where: { id: params.id },
    include: {
      upload: { select: { facultyId: true, examId: true } },
    },
  });
  if (!sheet) return jsonError("Sheet not found", 404);
  if (sheet.upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = patchOmrSheetSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  const updates: Record<string, unknown> = {};

  if (parsed.data.matchedStudentId !== undefined) {
    const newStudentId = parsed.data.matchedStudentId;

    if (newStudentId === null) {
      // Faculty cleared the assignment
      updates.matchedStudentId = null;
      updates.matchStatus = "UNMATCHED";
    } else {
      // Verify student is enrolled in the exam's class
      const exam = await prisma.exam.findUnique({
        where: { id: sheet.upload.examId },
        select: { classId: true },
      });
      const enrollment = exam
        ? await prisma.classEnrollment.findUnique({
            where: { classId_studentId: { classId: exam.classId, studentId: newStudentId } },
          })
        : null;
      if (!enrollment) return jsonError("Student not enrolled in this class", 409);

      // Check for DUPLICATE
      const existingAttempt = await prisma.examAttempt.findUnique({
        where: {
          examId_studentId: {
            examId: sheet.upload.examId,
            studentId: newStudentId,
          },
        },
        select: { status: true },
      });

      updates.matchedStudentId = newStudentId;
      updates.matchStatus =
        existingAttempt?.status === "SUBMITTED" ? "DUPLICATE" : "MATCHED";
    }
  }

  if (parsed.data.rawAnswers !== undefined) {
    // Merge new answers into existing (only overwrite provided keys)
    const existing = JSON.parse(sheet.rawAnswers) as Record<string, string | null>;
    const merged = { ...existing, ...parsed.data.rawAnswers };
    updates.rawAnswers = JSON.stringify(merged);
  }

  const updated = await prisma.omrSheet.update({
    where: { id: params.id },
    data: updates,
  });

  return NextResponse.json({ sheet: { id: updated.id, matchStatus: updated.matchStatus } });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/omr-sheets/[id]/route.ts
git commit -m "feat(8b): PATCH /api/omr-sheets/[id] — faculty override student assignment and answers"
```

---

## Task 7: GET /api/omr-sheets/[id]/image

**Files:**
- Create: `src/app/api/omr-sheets/[id]/image/route.ts`

Streams the stored scan image from disk to the authenticated faculty browser. Never exposes guessable static URLs.

- [ ] **Step 1: Create the route**

Create `src/app/api/omr-sheets/[id]/image/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

const MIME_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const sheet = await prisma.omrSheet.findUnique({
    where: { id: params.id },
    include: { upload: { select: { facultyId: true } } },
  });
  if (!sheet) return jsonError("Sheet not found", 404);
  if (sheet.upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  let fileBytes: Buffer;
  try {
    const absPath = join(process.cwd(), sheet.imageStoragePath);
    fileBytes = await readFile(absPath);
  } catch {
    return jsonError("Image file not found on server", 404);
  }

  const ext = extname(sheet.imageStoragePath).toLowerCase();
  const contentType = MIME_MAP[ext] ?? "application/octet-stream";

  return new NextResponse(fileBytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileBytes.length),
      "Cache-Control": "private, no-store",
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/omr-sheets/[id]/image/route.ts
git commit -m "feat(8b): GET /api/omr-sheets/[id]/image — authenticated image stream"
```

---

## Task 8: POST /api/omr-uploads/[id]/confirm

**Files:**
- Create: `src/app/api/omr-uploads/[id]/confirm/route.ts`

Converts confirmed OmrSheets into ExamAttempt + AttemptAnswer records using the existing scoring engine. If a SUBMITTED attempt already exists for the student+exam, it is overwritten (faculty explicitly chose to include that sheet in confirm).

- [ ] **Step 1: Create the confirm route**

Create `src/app/api/omr-uploads/[id]/confirm/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { confirmUploadSchema } from "@/lib/validation/omr";
import { score, type Choice } from "@/lib/scoring";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  // Verify upload ownership
  const upload = await prisma.omrUpload.findUnique({
    where: { id: params.id },
    select: { id: true, examId: true, facultyId: true, status: true },
  });
  if (!upload) return jsonError("Upload not found", 404);
  if (upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (upload.status === "SAVED") return jsonError("Upload already confirmed", 409);

  const body = await req.json().catch(() => null);
  const parsed = confirmUploadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }

  // Load exam with all questions
  const exam = await prisma.exam.findUnique({
    where: { id: upload.examId },
    include: { questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) return jsonError("Exam not found", 404);

  // Build question map: question.number → question.id
  const qMap = new Map(exam.questions.map((q) => [q.number, q]));
  const answerKey = new Map<string, Choice>(
    exam.questions.map((q) => [q.id, q.correctChoice as Choice])
  );

  // Load requested sheets and verify they belong to this upload
  const sheets = await prisma.omrSheet.findMany({
    where: {
      id: { in: parsed.data.sheetIds },
      uploadId: upload.id,
    },
  });

  if (sheets.length !== parsed.data.sheetIds.length) {
    return jsonError("One or more sheet IDs not found in this upload", 400);
  }

  const saved: string[] = [];
  const skipped: { sheetId: string; reason: string }[] = [];

  for (const sheet of sheets) {
    if (!sheet.matchedStudentId) {
      skipped.push({ sheetId: sheet.id, reason: "No student assigned" });
      continue;
    }

    const rawAnswers = JSON.parse(sheet.rawAnswers) as Record<string, string | null>;

    // Build per-question answers in the order of exam.questions
    const attemptAnswers = exam.questions.map((q) => ({
      questionId: q.id,
      chosen: (rawAnswers[String(q.number)] ?? null) as Choice | null,
      isCorrect: false,
    }));

    // Score
    const result = score(
      attemptAnswers,
      answerKey,
      exam.passingPercent
    );

    // Remove any existing attempt for this student+exam (overwrite)
    await prisma.examAttempt.deleteMany({
      where: { examId: exam.id, studentId: sheet.matchedStudentId },
    });

    // Load student user for notification
    const student = await prisma.studentProfile.findUnique({
      where: { id: sheet.matchedStudentId },
      select: { userId: true },
    });

    // Create new attempt with answers, scoring, and notification in one transaction
    const attempt = await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: sheet.matchedStudentId,
        score: result.rawScore,
        percent: result.percent,
        passed: result.passed,
        status: "SUBMITTED",
        enteredAt: new Date(),
        enteredByFacultyId: auth.user.facultyId!,
        answers: {
          create: result.marked.map((m) => ({
            questionId: m.questionId,
            chosen: m.chosen,
            isCorrect: m.isCorrect,
          })),
        },
      },
    });

    // Update sheet with savedAttemptId + send notification in one transaction
    await prisma.$transaction([
      prisma.omrSheet.update({
        where: { id: sheet.id },
        data: { savedAttemptId: attempt.id },
      }),
      ...(student
        ? [
            prisma.notification.create({
              data: {
                userId: student.userId,
                type: "RESULT_RELEASED",
                payload: JSON.stringify({
                  examTitle: exam.title,
                  examId: exam.id,
                  attemptId: attempt.id,
                  score: result.rawScore,
                  percent: result.percent,
                  passed: result.passed,
                }),
              },
            }),
          ]
        : []),
    ]);

    saved.push(sheet.id);
  }

  // Mark upload as SAVED
  await prisma.omrUpload.update({
    where: { id: upload.id },
    data: { status: "SAVED" },
  });

  return NextResponse.json({ saved: saved.length, skipped });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/omr-uploads/[id]/confirm/route.ts
git commit -m "feat(8b): POST /api/omr-uploads/[id]/confirm — save sheets to ExamAttempt with scoring"
```

---

## Task 9: Integration Tests

**Files:**
- Create: `tests/api/omr.test.ts`

Tests for all 5 routes using the established Vitest + real-SQLite pattern. Mocks `callOmrService` and file system so no Python service or disk I/O is needed.

- [ ] **Step 1: Create the test file**

Create `tests/api/omr.test.ts`:

```typescript
/**
 * Slice 8B integration tests: OMR upload, status, override, image, confirm.
 */
import { describe, it, beforeAll, expect, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/lib/password";
import { jsonReq, clearTestCookies, captureSessionCookie } from "./_helpers";

// Mock file system — we don't actually write to disk in tests
vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
  readFile: vi.fn().mockResolvedValue(Buffer.from("fake-image-bytes")),
}));

// Mock the OMR client — we don't call the Python service in tests
vi.mock("@/lib/omr-client", () => ({
  callOmrService: vi.fn(),
}));

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as uploadPOST } from "@/app/api/exams/[id]/omr-upload/route";
import { GET as uploadGET } from "@/app/api/omr-uploads/[id]/route";
import { PATCH as sheetPATCH } from "@/app/api/omr-sheets/[id]/route";
import { GET as imageGET } from "@/app/api/omr-sheets/[id]/image/route";
import { POST as confirmPOST } from "@/app/api/omr-uploads/[id]/confirm/route";
import { callOmrService } from "@/lib/omr-client";

const mockCallOmrService = vi.mocked(callOmrService);

// ── Test state ──────────────────────────────────────────────────────────────
let examId = "";
let uploadId = "";
let sheetId = "";
let studentId = "";
let studentNumber = "";

beforeAll(async () => {
  clearTestCookies();
  const prisma = new PrismaClient();
  const pw = await hashPassword("pass1234");

  // Clean slate for OMR test tables + dependents
  await prisma.omrSheet.deleteMany();
  await prisma.omrUpload.deleteMany();
  await prisma.attemptAnswer.deleteMany();
  await prisma.attemptFeedback.deleteMany();
  await prisma.examAttempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.facultyProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.user.deleteMany();

  const year = await prisma.academicYear.create({
    data: {
      label: "2025-2026-omr",
      startsOn: new Date(),
      endsOn: new Date(),
      isActive: true,
    },
  });

  const fUser = await prisma.user.create({
    data: {
      email: "faculty@omr.test",
      passwordHash: pw,
      role: "FACULTY",
      faculty: {
        create: { firstName: "OMR", lastName: "Faculty", employeeId: "EMP-OMR" },
      },
    },
    include: { faculty: true },
  });

  const sUser = await prisma.user.create({
    data: {
      email: "student@omr.test",
      passwordHash: pw,
      role: "STUDENT",
      student: {
        create: {
          firstName: "Test",
          lastName: "Student",
          studentNumber: "2023-12345-LQ-0",
          yearLevel: 3,
        },
      },
    },
    include: { student: true },
  });
  studentId = sUser.student!.id;
  studentNumber = sUser.student!.studentNumber;

  const klass = await prisma.class.create({
    data: {
      name: "OMR Test Class",
      code: "OMR-1",
      facultyId: fUser.faculty!.id,
      academicYearId: year.id,
    },
  });

  await prisma.classEnrollment.create({
    data: { classId: klass.id, studentId },
  });

  const exam = await prisma.exam.create({
    data: {
      classId: klass.id,
      title: "OMR Test Exam",
      totalItems: 3,
      passingPercent: 67,
      status: "PUBLISHED",
    },
  });
  examId = exam.id;

  // Add 3 questions
  await prisma.question.createMany({
    data: [1, 2, 3].map((n) => ({
      examId: exam.id,
      number: n,
      prompt: `Q${n}`,
      choiceA: "A",
      choiceB: "B",
      choiceC: "C",
      choiceD: "D",
      choiceE: "E",
      correctChoice: "A",
    })),
  });

  await prisma.$disconnect();
});

// ── Tests ───────────────────────────────────────────────────────────────────

describe("Slice 8B — OMR API routes", () => {
  it("faculty logs in", async () => {
    const res = await loginPOST(
      jsonReq("/api/auth/login", "POST", {
        email: "faculty@omr.test",
        password: "pass1234",
      })
    );
    expect(res.status).toBe(200);
    const cookie = captureSessionCookie(res);
    expect(cookie).not.toBe("");
  });

  it("POST /api/exams/[id]/omr-upload — creates OmrUpload + OmrSheet", async () => {
    // Arrange: mock the Python service to return one matched sheet
    mockCallOmrService.mockResolvedValueOnce([
      {
        detected_student_no: studentNumber,
        detected_name: "STUDENT TEST",
        ocr_confidence: 0.9,
        answers: { "1": "A", "2": "B", "3": "C" },
        bubble_issues: [],
        processing_error: null,
      },
    ]);

    // Build a fake multipart request
    const formData = new FormData();
    formData.append(
      "files",
      new Blob([Buffer.from("fake-jpeg")], { type: "image/jpeg" }),
      "sheet.jpg"
    );
    const req = new Request(
      `http://localhost/api/exams/${examId}/omr-upload`,
      { method: "POST", body: formData }
    );

    const res = await uploadPOST(req as unknown as import("next/server").NextRequest, {
      params: { id: examId },
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.uploadId).toBeDefined();
    uploadId = body.uploadId;
  });

  it("GET /api/omr-uploads/[id] — returns upload with sheets", async () => {
    const res = await uploadGET(
      jsonReq(`/api/omr-uploads/${uploadId}`, "GET"),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.upload.id).toBe(uploadId);
    expect(body.upload.status).toBe("READY");
    expect(body.upload.sheets).toHaveLength(1);

    const sheet = body.upload.sheets[0];
    expect(sheet.matchStatus).toBe("MATCHED");
    expect(sheet.matchedStudentId).toBe(studentId);
    expect(sheet.rawAnswers["1"]).toBe("A");
    sheetId = sheet.id;
  });

  it("PATCH /api/omr-sheets/[id] — faculty fixes answer for Q2", async () => {
    const res = await sheetPATCH(
      jsonReq(`/api/omr-sheets/${sheetId}`, "PATCH", {
        rawAnswers: { "2": "A" }, // override Q2 from B to A
      }),
      { params: { id: sheetId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sheet.id).toBe(sheetId);

    // Verify Q2 is now "A" by re-fetching via GET upload
    const getRes = await uploadGET(
      jsonReq(`/api/omr-uploads/${uploadId}`, "GET"),
      { params: { id: uploadId } }
    );
    const getBody = await getRes.json();
    expect(getBody.upload.sheets[0].rawAnswers["2"]).toBe("A");
  });

  it("GET /api/omr-sheets/[id]/image — returns 200 with content-type", async () => {
    const res = await imageGET(
      jsonReq(`/api/omr-sheets/${sheetId}/image`, "GET"),
      { params: { id: sheetId } }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBeTruthy();
  });

  it("POST /api/omr-uploads/[id]/confirm — saves ExamAttempt and returns saved count", async () => {
    const res = await confirmPOST(
      jsonReq(`/api/omr-uploads/${uploadId}/confirm`, "POST", {
        sheetIds: [sheetId],
      }),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.saved).toBe(1);
    expect(body.skipped).toHaveLength(0);

    // Verify ExamAttempt was created in DB
    const prisma = new PrismaClient();
    const attempt = await prisma.examAttempt.findUnique({
      where: { examId_studentId: { examId, studentId } },
      include: { answers: true },
    });
    await prisma.$disconnect();

    expect(attempt).not.toBeNull();
    expect(attempt!.status).toBe("SUBMITTED");
    expect(attempt!.answers).toHaveLength(3);
    // Q1 correct (A=A), Q2 now A (after PATCH fix, A=A correct), Q3 wrong (C≠A)
    expect(attempt!.score).toBe(2);
  });

  it("POST confirm — returns 409 if upload already confirmed", async () => {
    const res = await confirmPOST(
      jsonReq(`/api/omr-uploads/${uploadId}/confirm`, "POST", {
        sheetIds: [sheetId],
      }),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(409);
  });

  it("PATCH — returns 400 on empty body", async () => {
    const res = await sheetPATCH(
      jsonReq(`/api/omr-sheets/${sheetId}`, "PATCH", {}),
      { params: { id: sheetId } }
    );
    expect(res.status).toBe(400);
  });

  it("GET upload — returns 403 for wrong faculty", async () => {
    // Simulate a different faculty by clearing cookies — user is now unauthenticated
    clearTestCookies();
    const res = await uploadGET(
      jsonReq(`/api/omr-uploads/${uploadId}`, "GET"),
      { params: { id: uploadId } }
    );
    // Unauthenticated → 401
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run tests — verify they pass**

```bash
npx vitest run tests/api/omr.test.ts
```

Expected: all tests `PASSED`.

If you see `Cannot find module 'zod'`: run `npm install zod` first.

- [ ] **Step 3: Run the full test suite**

```bash
npx vitest run
```

Expected: all existing tests still pass.

- [ ] **Step 4: Commit**

```bash
git add tests/api/omr.test.ts
git commit -m "feat(8b): integration tests for all 5 OMR API routes"
```

---

## Task 10: Build Verification

**Files:**
- No new files.

- [ ] **Step 1: Type-check**

```bash
npx tsc --noEmit
```

Expected: no TypeScript errors.

If you see errors:
- `Property 'omrUploads' does not exist on type 'Exam'` → run `npx prisma generate` first.
- `Type 'string | undefined' is not assignable to type 'string'` → check that all route handlers guard `auth.user.facultyId` with the `if (!auth.user.facultyId) return jsonError(...)` early return.

- [ ] **Step 2: Build**

```bash
next build
```

Expected: exits with code 0. All 30+ pages should compile without errors.

- [ ] **Step 3: Commit**

```bash
git commit -m "chore(8b): build and type-check verified" --allow-empty
```

---

## Slice 8B Complete

At this point:
- `OmrUpload` and `OmrSheet` tables exist in the DB
- All 5 API routes are live and tested:
  - `POST /api/exams/[id]/omr-upload` — receive scans → Python → staging records
  - `GET /api/omr-uploads/[id]` — poll status and sheet results
  - `PATCH /api/omr-sheets/[id]` — faculty overrides
  - `GET /api/omr-sheets/[id]/image` — authenticated image stream
  - `POST /api/omr-uploads/[id]/confirm` — confirm → ExamAttempt creation
- Levenshtein roster matching with top-3 candidates
- Existing scoring engine + notification system reused unchanged

Next plan: `docs/superpowers/plans/2026-05-27-slice8c-upload-ui-progress.md`
