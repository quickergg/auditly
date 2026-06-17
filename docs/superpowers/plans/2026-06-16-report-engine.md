# Phase 3.1 — Report Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a dual-output (PDF + Excel) report engine with three report types (exam, class, student) backed by a shared builder → analytics → renderer pipeline.

**Architecture:** Each builder runs 2–3 Prisma queries, normalizes the results into a typed `{ meta, raw, analytics }` shape, and returns it. Two renderer families (PDF via `@react-pdf/renderer`, Excel via `exceljs`) each consume that shape independently. A registry wires builders to renderers; a single API route dispatches through the registry.

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma 5/SQLite, `@react-pdf/renderer`, `exceljs`, vitest

---

## File Map

| File | Action |
|---|---|
| `package.json` | Install `@react-pdf/renderer`, `exceljs` |
| `next.config.ts` (or `.js`) | Add `transpilePackages: ['@react-pdf/renderer']` |
| `src/lib/admin/reports/types.ts` | Create — all TypeScript interfaces |
| `src/lib/audit.ts` | Modify — add `REPORT_GENERATED` to `AuditAction` |
| `src/lib/admin/reports/analytics/computeExamAnalytics.ts` | Create |
| `src/lib/admin/reports/analytics/computeClassAnalytics.ts` | Create |
| `src/lib/admin/reports/analytics/computeStudentAnalytics.ts` | Create |
| `src/lib/admin/reports/__tests__/computeExamAnalytics.test.ts` | Create |
| `src/lib/admin/reports/__tests__/computeClassAnalytics.test.ts` | Create |
| `src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts` | Create |
| `src/lib/admin/reports/builders/buildExamReport.ts` | Create |
| `src/lib/admin/reports/builders/buildClassReport.ts` | Create |
| `src/lib/admin/reports/builders/buildStudentReport.ts` | Create |
| `src/lib/admin/reports/__tests__/buildExamReport.test.ts` | Create |
| `src/lib/admin/reports/__tests__/buildClassReport.test.ts` | Create |
| `src/lib/admin/reports/__tests__/buildStudentReport.test.ts` | Create |
| `src/lib/admin/reports/renderers/pdf/documents/ExamReportDocument.tsx` | Create |
| `src/lib/admin/reports/renderers/pdf/renderPdfExam.ts` | Create |
| `src/lib/admin/reports/renderers/pdf/documents/ClassReportDocument.tsx` | Create |
| `src/lib/admin/reports/renderers/pdf/renderPdfClass.ts` | Create |
| `src/lib/admin/reports/renderers/pdf/documents/StudentReportDocument.tsx` | Create |
| `src/lib/admin/reports/renderers/pdf/renderPdfStudent.ts` | Create |
| `src/lib/admin/reports/renderers/excel/renderExcelExam.ts` | Create |
| `src/lib/admin/reports/renderers/excel/renderExcelClass.ts` | Create |
| `src/lib/admin/reports/renderers/excel/renderExcelStudent.ts` | Create |
| `src/lib/admin/reports/registry.ts` | Create |
| `src/app/api/admin/reports/[type]/generate/route.ts` | Create |

---

## Task 1: Install dependencies and configure Next.js

**Files:**
- Modify: `package.json` (via npm)
- Modify: `next.config.ts` or `next.config.js`

- [ ] **Step 1: Install packages**

```bash
npm install @react-pdf/renderer exceljs
```

Expected: both packages appear in `node_modules/`. No peer-dependency errors.

- [ ] **Step 2: Find the Next.js config file**

```bash
ls next.config.*
```

Look for `next.config.ts` or `next.config.js`. Open whichever exists.

- [ ] **Step 3: Add `transpilePackages`**

`@react-pdf/renderer` uses Node-only code that Next.js must transpile rather than bundle for the browser. Without this, the build throws a `Module not found: Can't resolve 'canvas'` or similar error.

If the config currently looks like:

```ts
// next.config.ts
import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // ... existing options
};
export default nextConfig;
```

Add `transpilePackages`:

```ts
import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // ... existing options
  transpilePackages: ["@react-pdf/renderer"],
};
export default nextConfig;
```

If the file is `.js`:
```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  // ... existing options
  transpilePackages: ["@react-pdf/renderer"],
};
module.exports = nextConfig;
```

- [ ] **Step 4: Verify dev server still starts**

```bash
npx next build 2>&1 | tail -5
```

Expected: build completes (or shows only the pre-existing TypeScript error in OmrUploadModal — not new errors).

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json next.config.*
git commit -m "chore: install @react-pdf/renderer and exceljs; configure transpile"
```

---

## Task 2: Create `types.ts`

**Files:**
- Create: `src/lib/admin/reports/types.ts`

> **Note on `ClassRaw.attempts`:** The spec lists `studentId: string` in `ClassRaw.attempts`. In this plan, we normalize that field to `studentNumber: string` at build time (inside `normalizeClassRaw`) so that `computeClassAnalytics` can match attempts to students without needing a separate ID→studentNumber lookup. This is a plan-level clarification, not a spec conflict.

- [ ] **Step 1: Create the types file**

Create `src/lib/admin/reports/types.ts` with this exact content:

```ts
// src/lib/admin/reports/types.ts

// ─── Shared ──────────────────────────────────────────────────────────────────

export type InsightBadge = "Strong" | "Satisfactory" | "At Risk" | "Needs Review";

export interface ReportMeta {
  generatedAt: Date;
  generatedBy: string;         // actorEmail — written to AuditLog
  academicYear: string | null; // "2025-2026" or null (all years)
}

export interface StudentSummary {
  studentNumber: string;
  firstName: string;
  lastName: string;
  yearLevel: number;
}

export interface BufferResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

// ─── Raw layer (DB-shaped; no computed analytics) ────────────────────────────

export interface ExamRaw {
  exam: {
    title: string;
    totalItems: number;
    passingPercent: number;
    publishedAt: Date | null;
    class: { name: string; code: string; academicYear: string };
    faculty: { firstName: string; lastName: string };
  };
  attempts: {
    student: StudentSummary;
    score: number | null;
    percent: number | null;
    passed: boolean | null;
  }[];
  questions: {
    number: number;
    topic: string | null;
    aiDifficulty: string | null;
    // counted at fetch time from AttemptAnswer rows; not analytics
    correctCount: number;
    totalAnswers: number;
  }[];
}

export interface ClassRaw {
  class: {
    name: string;
    code: string;
    academicYear: string;
    faculty: { firstName: string; lastName: string };
  };
  students: StudentSummary[];
  exams: { id: string; title: string; passingPercent: number }[];
  // studentNumber is normalized from Prisma studentId inside normalizeClassRaw()
  attempts: {
    studentNumber: string;
    examId: string;
    percent: number | null;
    passed: boolean | null;
  }[];
}

export interface StudentRaw {
  student: StudentSummary & { email: string };
  attempts: {
    percent: number | null;
    passed: boolean | null;
    enteredAt: Date | null;
    exam: { title: string; class: string; passingPercent: number };
  }[];
}

// ─── Analytics layer (pure functions of raw; no Prisma) ──────────────────────

export interface ExamAnalytics {
  stats: {
    attemptCount: number;
    passCount: number;
    failCount: number;
    avgPercent: number | null;
    passRate: number | null; // 0–100
  };
  perAttempt: { studentNumber: string; insightBadge: InsightBadge | null }[];
  perQuestion: { number: number; difficultyIndex: number }[]; // correctCount / totalAnswers
}

export interface ClassAnalytics {
  classStats: {
    totalStudents: number;
    totalExams: number;
    overallPassRate: number | null;
    overallAvgPercent: number | null;
  };
  perExam: { id: string; passRate: number | null; avgPercent: number | null }[];
  perStudent: { studentNumber: string; avgPercent: number | null; passCount: number }[];
}

export interface StudentAnalytics {
  stats: {
    totalAttempts: number;
    passCount: number;
    failCount: number;
    avgPercent: number | null;
  };
  // Linear regression slope over chronological percent sequence.
  // "insufficient_data" when fewer than 3 submitted attempts exist.
  trend: "improving" | "stable" | "declining" | "insufficient_data";
}

// ─── Combined report types ────────────────────────────────────────────────────

export interface ExamReportData    { meta: ReportMeta; raw: ExamRaw;    analytics: ExamAnalytics }
export interface ClassReportData   { meta: ReportMeta; raw: ClassRaw;   analytics: ClassAnalytics }
export interface StudentReportData { meta: ReportMeta; raw: StudentRaw; analytics: StudentAnalytics }

export type ReportData = ExamReportData | ClassReportData | StudentReportData;
export type ReportType = "exam" | "class" | "student";
export type OutputFormat = "pdf" | "excel";
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep "reports/types"
```

Expected: no output (no errors in the new file).

- [ ] **Step 3: Commit**

```bash
git add src/lib/admin/reports/types.ts
git commit -m "feat(reports): add TypeScript interfaces for report engine"
```

---

## Task 3: Add `REPORT_GENERATED` to `AuditAction`

**Files:**
- Modify: `src/lib/audit.ts`

- [ ] **Step 1: Read the current file**

Read `src/lib/audit.ts`. The `AuditAction` const currently has 3 keys:
`RESULT_PUBLISHED`, `QUESTIONS_SAVED`, `EXPORT_DOWNLOADED`.

- [ ] **Step 2: Add the new constant**

Find the `AuditAction` block and add `REPORT_GENERATED`:

**Before:**
```ts
export const AuditAction = {
  RESULT_PUBLISHED:  "RESULT_PUBLISHED",
  QUESTIONS_SAVED:   "QUESTIONS_SAVED",
  EXPORT_DOWNLOADED: "EXPORT_DOWNLOADED",
} as const;
```

**After:**
```ts
export const AuditAction = {
  RESULT_PUBLISHED:  "RESULT_PUBLISHED",
  QUESTIONS_SAVED:   "QUESTIONS_SAVED",
  EXPORT_DOWNLOADED: "EXPORT_DOWNLOADED",
  REPORT_GENERATED:  "REPORT_GENERATED",
} as const;
```

The `AuditEntry.action` union type (`typeof AuditAction[keyof typeof AuditAction]`) expands automatically — no other changes needed.

- [ ] **Step 3: Run tests to verify no regressions**

```bash
npx vitest run src/lib/__tests__/audit.test.ts
```

Expected: 5/5 pass (the tests use `AuditAction.RESULT_PUBLISHED` which still exists).

- [ ] **Step 4: Commit**

```bash
git add src/lib/audit.ts
git commit -m "feat(reports): add REPORT_GENERATED to AuditAction"
```

---

## Task 4: `computeExamAnalytics` (TDD)

**Files:**
- Create: `src/lib/admin/reports/__tests__/computeExamAnalytics.test.ts`
- Create: `src/lib/admin/reports/analytics/computeExamAnalytics.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/admin/reports/__tests__/computeExamAnalytics.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { computeExamAnalytics } from "@/lib/admin/reports/analytics/computeExamAnalytics";
import type { ExamRaw } from "@/lib/admin/reports/types";

const baseExam: ExamRaw["exam"] = {
  title: "Midterm",
  totalItems: 50,
  passingPercent: 75,
  publishedAt: null,
  class: { name: "BSA-4A", code: "BSA4A-2025", academicYear: "2025-2026" },
  faculty: { firstName: "Jane", lastName: "Santos" },
};

const makeAttempt = (
  studentNumber: string,
  percent: number | null,
  passed: boolean | null
): ExamRaw["attempts"][number] => ({
  student: { studentNumber, firstName: "Test", lastName: "Student", yearLevel: 4 },
  score: percent !== null ? Math.round((percent / 100) * 50) : null,
  percent,
  passed,
});

const makeQuestion = (
  number: number,
  correctCount: number,
  totalAnswers: number
): ExamRaw["questions"][number] => ({
  number,
  topic: null,
  aiDifficulty: null,
  correctCount,
  totalAnswers,
});

describe("computeExamAnalytics()", () => {
  it("computes correct stats for a basic case", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [
        makeAttempt("2021-0001", 80, true),
        makeAttempt("2021-0002", 60, false),
        makeAttempt("2021-0003", 90, true),
      ],
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.stats.attemptCount).toBe(3);
    expect(result.stats.passCount).toBe(2);
    expect(result.stats.failCount).toBe(1);
    expect(result.stats.avgPercent).toBeCloseTo(76.67, 1);
    expect(result.stats.passRate).toBeCloseTo(66.67, 1);
  });

  it("returns null avgPercent and passRate when no attempts", () => {
    const raw: ExamRaw = { exam: baseExam, attempts: [], questions: [] };
    const result = computeExamAnalytics(raw);
    expect(result.stats.avgPercent).toBeNull();
    expect(result.stats.passRate).toBeNull();
    expect(result.stats.attemptCount).toBe(0);
  });

  it("assigns correct insightBadge — Strong when percent >= 85", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [makeAttempt("2021-0001", 90, true)],
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perAttempt[0].insightBadge).toBe("Strong");
  });

  it("assigns correct insightBadge — Needs Review when percent < passingPercent - 15", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [makeAttempt("2021-0001", 55, false)], // 75 - 15 = 60, so 55 < 60 → Needs Review
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perAttempt[0].insightBadge).toBe("Needs Review");
  });

  it("sets insightBadge to null when percent is null", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [makeAttempt("2021-0001", null, null)],
      questions: [],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perAttempt[0].insightBadge).toBeNull();
  });

  it("computes difficultyIndex as correctCount / totalAnswers", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [],
      questions: [makeQuestion(1, 30, 40)],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perQuestion[0].difficultyIndex).toBeCloseTo(0.75);
  });

  it("sets difficultyIndex to 0 when totalAnswers is 0 (no division by zero)", () => {
    const raw: ExamRaw = {
      exam: baseExam,
      attempts: [],
      questions: [makeQuestion(1, 0, 0)],
    };
    const result = computeExamAnalytics(raw);
    expect(result.perQuestion[0].difficultyIndex).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/admin/reports/__tests__/computeExamAnalytics.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/admin/reports/analytics/computeExamAnalytics'`

- [ ] **Step 3: Create the implementation**

Create `src/lib/admin/reports/analytics/computeExamAnalytics.ts`:

```ts
import { buildInsightBadge } from "@/lib/assessment-list";
import type { ExamRaw, ExamAnalytics, InsightBadge } from "@/lib/admin/reports/types";

export function computeExamAnalytics(raw: ExamRaw): ExamAnalytics {
  const attemptCount = raw.attempts.length;
  const passCount    = raw.attempts.filter((a) => a.passed === true).length;
  const failCount    = raw.attempts.filter((a) => a.passed === false).length;

  const nonNullPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const avgPercent =
    nonNullPercents.length > 0
      ? nonNullPercents.reduce((sum, p) => sum + p, 0) / nonNullPercents.length
      : null;

  const passRate = attemptCount > 0 ? (passCount / attemptCount) * 100 : null;

  const perAttempt = raw.attempts.map((a) => ({
    studentNumber: a.student.studentNumber,
    insightBadge:
      a.percent !== null
        ? (buildInsightBadge(a.percent, raw.exam.passingPercent) as InsightBadge)
        : null,
  }));

  const perQuestion = raw.questions.map((q) => ({
    number: q.number,
    difficultyIndex: q.totalAnswers > 0 ? q.correctCount / q.totalAnswers : 0,
  }));

  return {
    stats: { attemptCount, passCount, failCount, avgPercent, passRate },
    perAttempt,
    perQuestion,
  };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run src/lib/admin/reports/__tests__/computeExamAnalytics.test.ts
```

Expected: PASS (7/7)

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/analytics/computeExamAnalytics.ts src/lib/admin/reports/__tests__/computeExamAnalytics.test.ts
git commit -m "feat(reports): add computeExamAnalytics with unit tests"
```

---

## Task 5: `computeClassAnalytics` (TDD)

**Files:**
- Create: `src/lib/admin/reports/__tests__/computeClassAnalytics.test.ts`
- Create: `src/lib/admin/reports/analytics/computeClassAnalytics.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/admin/reports/__tests__/computeClassAnalytics.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { computeClassAnalytics } from "@/lib/admin/reports/analytics/computeClassAnalytics";
import type { ClassRaw } from "@/lib/admin/reports/types";

const baseClass: ClassRaw["class"] = {
  name: "Auditing Theory",
  code: "AUDT-4A",
  academicYear: "2025-2026",
  faculty: { firstName: "Jane", lastName: "Santos" },
};

const students = [
  { studentNumber: "2021-0001", firstName: "Alice", lastName: "Reyes",   yearLevel: 4 },
  { studentNumber: "2021-0002", firstName: "Bob",   lastName: "Santos",  yearLevel: 4 },
];

const exams = [
  { id: "exam-1", title: "Midterm", passingPercent: 75 },
  { id: "exam-2", title: "Final",   passingPercent: 75 },
];

describe("computeClassAnalytics()", () => {
  it("computes overall pass rate across all exams", () => {
    const raw: ClassRaw = {
      class: baseClass, students, exams,
      attempts: [
        { studentNumber: "2021-0001", examId: "exam-1", percent: 80, passed: true },
        { studentNumber: "2021-0002", examId: "exam-1", percent: 60, passed: false },
        { studentNumber: "2021-0001", examId: "exam-2", percent: 90, passed: true },
        { studentNumber: "2021-0002", examId: "exam-2", percent: 70, passed: false },
      ],
    };
    const result = computeClassAnalytics(raw);
    // 2 passed out of 4 attempts = 50%
    expect(result.classStats.overallPassRate).toBeCloseTo(50);
    expect(result.classStats.overallAvgPercent).toBeCloseTo(75);
  });

  it("returns null overallPassRate when no attempts", () => {
    const raw: ClassRaw = { class: baseClass, students, exams, attempts: [] };
    const result = computeClassAnalytics(raw);
    expect(result.classStats.overallPassRate).toBeNull();
    expect(result.classStats.overallAvgPercent).toBeNull();
  });

  it("reports totalStudents and totalExams from raw", () => {
    const raw: ClassRaw = { class: baseClass, students, exams, attempts: [] };
    const result = computeClassAnalytics(raw);
    expect(result.classStats.totalStudents).toBe(2);
    expect(result.classStats.totalExams).toBe(2);
  });

  it("computes perExam pass rate correctly", () => {
    const raw: ClassRaw = {
      class: baseClass, students, exams,
      attempts: [
        { studentNumber: "2021-0001", examId: "exam-1", percent: 80, passed: true },
        { studentNumber: "2021-0002", examId: "exam-1", percent: 60, passed: false },
      ],
    };
    const result = computeClassAnalytics(raw);
    const exam1 = result.perExam.find((e) => e.id === "exam-1")!;
    expect(exam1.passRate).toBeCloseTo(50);
    expect(exam1.avgPercent).toBeCloseTo(70);
    // exam-2 has no attempts
    const exam2 = result.perExam.find((e) => e.id === "exam-2")!;
    expect(exam2.passRate).toBeNull();
    expect(exam2.avgPercent).toBeNull();
  });

  it("computes perStudent avgPercent and passCount", () => {
    const raw: ClassRaw = {
      class: baseClass, students, exams,
      attempts: [
        { studentNumber: "2021-0001", examId: "exam-1", percent: 80, passed: true },
        { studentNumber: "2021-0001", examId: "exam-2", percent: 90, passed: true },
        { studentNumber: "2021-0002", examId: "exam-1", percent: 60, passed: false },
      ],
    };
    const result = computeClassAnalytics(raw);
    const alice = result.perStudent.find((s) => s.studentNumber === "2021-0001")!;
    expect(alice.avgPercent).toBeCloseTo(85);
    expect(alice.passCount).toBe(2);
    const bob = result.perStudent.find((s) => s.studentNumber === "2021-0002")!;
    expect(bob.avgPercent).toBeCloseTo(60);
    expect(bob.passCount).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/admin/reports/__tests__/computeClassAnalytics.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create the implementation**

Create `src/lib/admin/reports/analytics/computeClassAnalytics.ts`:

```ts
import type { ClassRaw, ClassAnalytics } from "@/lib/admin/reports/types";

export function computeClassAnalytics(raw: ClassRaw): ClassAnalytics {
  const totalStudents = raw.students.length;
  const totalExams    = raw.exams.length;
  const totalAttempts = raw.attempts.length;
  const totalPassed   = raw.attempts.filter((a) => a.passed === true).length;

  const allPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const overallPassRate =
    totalAttempts > 0 ? (totalPassed / totalAttempts) * 100 : null;
  const overallAvgPercent =
    allPercents.length > 0
      ? allPercents.reduce((s, p) => s + p, 0) / allPercents.length
      : null;

  const perExam = raw.exams.map((exam) => {
    const examAttempts = raw.attempts.filter((a) => a.examId === exam.id);
    const passed       = examAttempts.filter((a) => a.passed === true).length;
    const count        = examAttempts.length;
    const percents     = examAttempts
      .map((a) => a.percent)
      .filter((p): p is number => p !== null);
    return {
      id: exam.id,
      passRate:   count > 0 ? (passed / count) * 100 : null,
      avgPercent: percents.length > 0 ? percents.reduce((s, p) => s + p, 0) / percents.length : null,
    };
  });

  const perStudent = raw.students.map((student) => {
    const studentAttempts = raw.attempts.filter(
      (a) => a.studentNumber === student.studentNumber
    );
    const passCount   = studentAttempts.filter((a) => a.passed === true).length;
    const percents    = studentAttempts
      .map((a) => a.percent)
      .filter((p): p is number => p !== null);
    const avgPercent  =
      percents.length > 0 ? percents.reduce((s, p) => s + p, 0) / percents.length : null;
    return { studentNumber: student.studentNumber, avgPercent, passCount };
  });

  return {
    classStats: { totalStudents, totalExams, overallPassRate, overallAvgPercent },
    perExam,
    perStudent,
  };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run src/lib/admin/reports/__tests__/computeClassAnalytics.test.ts
```

Expected: PASS (5/5)

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/analytics/computeClassAnalytics.ts src/lib/admin/reports/__tests__/computeClassAnalytics.test.ts
git commit -m "feat(reports): add computeClassAnalytics with unit tests"
```

---

## Task 6: `computeStudentAnalytics` (TDD)

**Files:**
- Create: `src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts`
- Create: `src/lib/admin/reports/analytics/computeStudentAnalytics.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { computeStudentAnalytics } from "@/lib/admin/reports/analytics/computeStudentAnalytics";
import type { StudentRaw } from "@/lib/admin/reports/types";

const baseStudent: StudentRaw["student"] = {
  studentNumber: "2021-0001",
  firstName: "Alice",
  lastName: "Reyes",
  yearLevel: 4,
  email: "alice@school.edu",
};

const makeAttempt = (percent: number | null, passed: boolean | null) => ({
  percent,
  passed,
  enteredAt: new Date(),
  exam: { title: "Midterm", class: "BSA-4A", passingPercent: 75 },
});

describe("computeStudentAnalytics()", () => {
  it("computes correct stats", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [
        makeAttempt(80, true),
        makeAttempt(60, false),
        makeAttempt(90, true),
      ],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.stats.totalAttempts).toBe(3);
    expect(result.stats.passCount).toBe(2);
    expect(result.stats.failCount).toBe(1);
    expect(result.stats.avgPercent).toBeCloseTo(76.67, 1);
  });

  it("returns null avgPercent when all percents are null", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(null, null)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.stats.avgPercent).toBeNull();
  });

  it("returns insufficient_data when fewer than 3 attempts", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(80, true), makeAttempt(85, true)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("insufficient_data");
  });

  it("detects improving trend (rising percents)", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(60, false), makeAttempt(70, false), makeAttempt(85, true), makeAttempt(90, true)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("improving");
  });

  it("detects declining trend (falling percents)", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(90, true), makeAttempt(75, true), makeAttempt(60, false), makeAttempt(50, false)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("declining");
  });

  it("detects stable trend (flat percents)", () => {
    const raw: StudentRaw = {
      student: baseStudent,
      attempts: [makeAttempt(76, true), makeAttempt(77, true), makeAttempt(76, true)],
    };
    const result = computeStudentAnalytics(raw);
    expect(result.trend).toBe("stable");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create the implementation**

Create `src/lib/admin/reports/analytics/computeStudentAnalytics.ts`:

```ts
import type { StudentRaw, StudentAnalytics } from "@/lib/admin/reports/types";

// Percent-per-exam slope must exceed this magnitude to register as a trend
const TREND_SLOPE_THRESHOLD = 2;

export function computeStudentAnalytics(raw: StudentRaw): StudentAnalytics {
  const totalAttempts = raw.attempts.length;
  const passCount     = raw.attempts.filter((a) => a.passed === true).length;
  const failCount     = raw.attempts.filter((a) => a.passed === false).length;

  const nonNullPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const avgPercent =
    nonNullPercents.length > 0
      ? nonNullPercents.reduce((s, p) => s + p, 0) / nonNullPercents.length
      : null;

  let trend: StudentAnalytics["trend"] = "insufficient_data";

  if (nonNullPercents.length >= 3) {
    const n     = nonNullPercents.length;
    const xMean = (n - 1) / 2;
    const yMean = nonNullPercents.reduce((s, p) => s + p, 0) / n;

    let numerator   = 0;
    let denominator = 0;
    for (let i = 0; i < n; i++) {
      numerator   += (i - xMean) * (nonNullPercents[i] - yMean);
      denominator += (i - xMean) ** 2;
    }

    const slope = denominator > 0 ? numerator / denominator : 0;

    if (slope > TREND_SLOPE_THRESHOLD)       trend = "improving";
    else if (slope < -TREND_SLOPE_THRESHOLD) trend = "declining";
    else                                     trend = "stable";
  }

  return { stats: { totalAttempts, passCount, failCount, avgPercent }, trend };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts
```

Expected: PASS (6/6)

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/analytics/computeStudentAnalytics.ts src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts
git commit -m "feat(reports): add computeStudentAnalytics with trend detection"
```

---

## Task 7: `buildExamReport` (TDD)

**Files:**
- Create: `src/lib/admin/reports/__tests__/buildExamReport.test.ts`
- Create: `src/lib/admin/reports/builders/buildExamReport.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/admin/reports/__tests__/buildExamReport.test.ts`:

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mockExam = {
  title: "Midterm",
  totalItems: 50,
  passingPercent: 75,
  publishedAt: null,
  class: {
    name: "BSA-4A",
    code: "BSA4A-2025",
    academicYear: { label: "2025-2026" },
    faculty: { firstName: "Jane", lastName: "Santos" },
  },
};

const mockAttempts = [
  {
    student: { studentNumber: "2021-0001", firstName: "Alice", lastName: "Reyes", yearLevel: 4 },
    score: 40,
    percent: 80,
    passed: true,
  },
];

const mockQuestions = [
  {
    number: 1,
    topic: "Taxation",
    aiDifficulty: "Medium",
    attemptAnswers: [{ isCorrect: true }, { isCorrect: false }],
  },
];

function makeMockPrisma() {
  return {
    exam: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(mockExam),
    },
    examAttempt: {
      findMany: vi.fn().mockResolvedValue(mockAttempts),
    },
    question: {
      findMany: vi.fn().mockResolvedValue(mockQuestions),
    },
  } as unknown as PrismaClient;
}

describe("buildExamReport()", () => {
  let prisma: PrismaClient;

  beforeEach(() => {
    prisma = makeMockPrisma();
  });

  it("returns an ExamReportData with meta, raw, and analytics fields", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    const result = await buildExamReport("exam-1", { generatedBy: "admin@school.edu", academicYear: "2025-2026" }, prisma);
    expect(result.meta.generatedBy).toBe("admin@school.edu");
    expect(result.meta.generatedAt).toBeInstanceOf(Date);
    expect(result.raw.exam.title).toBe("Midterm");
    expect(result.analytics.stats.attemptCount).toBe(1);
  });

  it("queries prisma.exam.findUniqueOrThrow with the given examId", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    await buildExamReport("exam-xyz", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect((prisma.exam.findUniqueOrThrow as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "exam-xyz" } })
    );
  });

  it("normalizes questions into correctCount and totalAnswers", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    const result = await buildExamReport("exam-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.questions[0].correctCount).toBe(1);
    expect(result.raw.questions[0].totalAnswers).toBe(2);
  });

  it("computes difficultyIndex in analytics for each question", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    const result = await buildExamReport("exam-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.analytics.perQuestion[0].difficultyIndex).toBeCloseTo(0.5);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/admin/reports/__tests__/buildExamReport.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create the implementation**

Create `src/lib/admin/reports/builders/buildExamReport.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import type { ExamRaw, ExamReportData, ReportMeta, StudentSummary } from "@/lib/admin/reports/types";
import { computeExamAnalytics } from "@/lib/admin/reports/analytics/computeExamAnalytics";

export function normalizeExamRaw(
  examRow: {
    title: string; totalItems: number; passingPercent: number; publishedAt: Date | null;
    class: { name: string; code: string; academicYear: { label: string }; faculty: { firstName: string; lastName: string } };
  },
  attemptRows: { student: StudentSummary; score: number | null; percent: number | null; passed: boolean | null }[],
  questionRows: { number: number; topic: string | null; aiDifficulty: string | null; attemptAnswers: { isCorrect: boolean }[] }[]
): ExamRaw {
  return {
    exam: {
      title:          examRow.title,
      totalItems:     examRow.totalItems,
      passingPercent: examRow.passingPercent,
      publishedAt:    examRow.publishedAt,
      class: {
        name:          examRow.class.name,
        code:          examRow.class.code,
        academicYear:  examRow.class.academicYear.label,
      },
      faculty: {
        firstName: examRow.class.faculty.firstName,
        lastName:  examRow.class.faculty.lastName,
      },
    },
    attempts: attemptRows,
    questions: questionRows.map((q) => ({
      number:       q.number,
      topic:        q.topic,
      aiDifficulty: q.aiDifficulty,
      correctCount: q.attemptAnswers.filter((a) => a.isCorrect).length,
      totalAnswers: q.attemptAnswers.length,
    })),
  };
}

export async function buildExamReport(
  examId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<ExamReportData> {
  const [examRow, attemptRows, questionRows] = await Promise.all([
    prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      include: {
        class: { include: { faculty: true, academicYear: true } },
      },
    }),
    prisma.examAttempt.findMany({
      where: { examId, status: "SUBMITTED" },
      include: {
        student: {
          select: { studentNumber: true, firstName: true, lastName: true, yearLevel: true },
        },
      },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    prisma.question.findMany({
      where: { examId },
      select: {
        number:        true,
        topic:         true,
        aiDifficulty:  true,
        attemptAnswers: {
          where:  { attempt: { status: "SUBMITTED" } },
          select: { isCorrect: true },
        },
      },
      orderBy: { number: "asc" },
    }),
  ]);

  const raw       = normalizeExamRaw(examRow as never, attemptRows as never, questionRows);
  const analytics = computeExamAnalytics(raw);

  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run src/lib/admin/reports/__tests__/buildExamReport.test.ts
```

Expected: PASS (4/4)

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/builders/buildExamReport.ts src/lib/admin/reports/__tests__/buildExamReport.test.ts
git commit -m "feat(reports): add buildExamReport with normalizer and tests"
```

---

## Task 8: `buildClassReport` (TDD)

**Files:**
- Create: `src/lib/admin/reports/__tests__/buildClassReport.test.ts`
- Create: `src/lib/admin/reports/builders/buildClassReport.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/admin/reports/__tests__/buildClassReport.test.ts`:

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mockClass = {
  name: "Auditing Theory",
  code: "AUDT-4A",
  faculty: { firstName: "Jane", lastName: "Santos" },
  academicYear: { label: "2025-2026" },
};

const mockEnrollments = [
  {
    studentId: "prisma-id-1",
    student: { studentNumber: "2021-0001", firstName: "Alice", lastName: "Reyes", yearLevel: 4 },
  },
  {
    studentId: "prisma-id-2",
    student: { studentNumber: "2021-0002", firstName: "Bob", lastName: "Santos", yearLevel: 4 },
  },
];

const mockAttempts = [
  {
    studentId: "prisma-id-1",
    examId: "exam-1",
    percent: 80,
    passed: true,
    exam: { id: "exam-1", title: "Midterm", passingPercent: 75 },
  },
  {
    studentId: "prisma-id-2",
    examId: "exam-1",
    percent: 60,
    passed: false,
    exam: { id: "exam-1", title: "Midterm", passingPercent: 75 },
  },
];

function makeMockPrisma() {
  return {
    class: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(mockClass),
    },
    classEnrollment: {
      findMany: vi.fn().mockResolvedValue(mockEnrollments),
    },
    examAttempt: {
      findMany: vi.fn().mockResolvedValue(mockAttempts),
    },
  } as unknown as PrismaClient;
}

describe("buildClassReport()", () => {
  let prisma: PrismaClient;

  beforeEach(() => {
    prisma = makeMockPrisma();
  });

  it("returns ClassReportData with meta, raw, analytics", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: "2025-2026" }, prisma);
    expect(result.meta.generatedBy).toBe("admin@school.edu");
    expect(result.raw.class.name).toBe("Auditing Theory");
    expect(result.raw.students).toHaveLength(2);
  });

  it("normalizes studentId to studentNumber in attempts", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.attempts[0].studentNumber).toBe("2021-0001");
    expect(result.raw.attempts[1].studentNumber).toBe("2021-0002");
  });

  it("derives unique exams from the attempts list", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.exams).toHaveLength(1);
    expect(result.raw.exams[0].title).toBe("Midterm");
  });

  it("computes analytics.classStats correctly", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.analytics.classStats.totalStudents).toBe(2);
    expect(result.analytics.classStats.totalExams).toBe(1);
    expect(result.analytics.classStats.overallPassRate).toBeCloseTo(50);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/admin/reports/__tests__/buildClassReport.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create the implementation**

Create `src/lib/admin/reports/builders/buildClassReport.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import type { ClassRaw, ClassReportData, ReportMeta, StudentSummary } from "@/lib/admin/reports/types";
import { computeClassAnalytics } from "@/lib/admin/reports/analytics/computeClassAnalytics";

export function normalizeClassRaw(
  classRow: {
    name: string; code: string;
    faculty: { firstName: string; lastName: string };
    academicYear: { label: string };
  },
  enrollmentRows: { studentId: string; student: StudentSummary }[],
  attemptRows: {
    studentId: string; examId: string; percent: number | null; passed: boolean | null;
    exam: { id: string; title: string; passingPercent: number };
  }[]
): ClassRaw {
  // Build a map from Prisma StudentProfile.id → studentNumber
  const idToNumber = new Map<string, string>(
    enrollmentRows.map((e) => [e.studentId, e.student.studentNumber])
  );

  const students: StudentSummary[] = enrollmentRows.map((e) => e.student);

  // Derive unique exams from attempt rows (preserving order of first appearance)
  const examMap = new Map<string, { id: string; title: string; passingPercent: number }>();
  for (const a of attemptRows) {
    if (!examMap.has(a.exam.id)) examMap.set(a.exam.id, a.exam);
  }
  const exams = Array.from(examMap.values());

  const attempts = attemptRows.map((a) => ({
    studentNumber: idToNumber.get(a.studentId) ?? a.studentId,
    examId:        a.examId,
    percent:       a.percent,
    passed:        a.passed,
  }));

  return {
    class: {
      name:         classRow.name,
      code:         classRow.code,
      academicYear: classRow.academicYear.label,
      faculty:      { firstName: classRow.faculty.firstName, lastName: classRow.faculty.lastName },
    },
    students,
    exams,
    attempts,
  };
}

export async function buildClassReport(
  classId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<ClassReportData> {
  const [classRow, enrollmentRows, attemptRows] = await Promise.all([
    prisma.class.findUniqueOrThrow({
      where: { id: classId },
      include: { faculty: true, academicYear: true },
    }),
    prisma.classEnrollment.findMany({
      where: { classId },
      include: {
        student: {
          select: { studentNumber: true, firstName: true, lastName: true, yearLevel: true },
        },
      },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    prisma.examAttempt.findMany({
      where: { exam: { classId }, status: "SUBMITTED" },
      select: {
        studentId: true,
        examId:    true,
        percent:   true,
        passed:    true,
        exam: { select: { id: true, title: true, passingPercent: true } },
      },
    }),
  ]);

  const raw       = normalizeClassRaw(classRow as never, enrollmentRows as never, attemptRows as never);
  const analytics = computeClassAnalytics(raw);

  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run src/lib/admin/reports/__tests__/buildClassReport.test.ts
```

Expected: PASS (4/4)

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/builders/buildClassReport.ts src/lib/admin/reports/__tests__/buildClassReport.test.ts
git commit -m "feat(reports): add buildClassReport with studentId→studentNumber normalization"
```

---

## Task 9: `buildStudentReport` (TDD)

**Files:**
- Create: `src/lib/admin/reports/__tests__/buildStudentReport.test.ts`
- Create: `src/lib/admin/reports/builders/buildStudentReport.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/admin/reports/__tests__/buildStudentReport.test.ts`:

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mockStudent = {
  studentNumber: "2021-0001",
  firstName: "Alice",
  lastName: "Reyes",
  yearLevel: 4,
  user: { email: "alice@school.edu" },
};

const mockAttempts = [
  {
    percent: 80,
    passed: true,
    enteredAt: new Date("2025-09-01"),
    exam: { title: "Midterm", passingPercent: 75, class: { name: "BSA-4A" } },
  },
  {
    percent: 85,
    passed: true,
    enteredAt: new Date("2025-11-01"),
    exam: { title: "Final", passingPercent: 75, class: { name: "BSA-4A" } },
  },
  {
    percent: 90,
    passed: true,
    enteredAt: new Date("2026-01-01"),
    exam: { title: "Q3 Exam", passingPercent: 75, class: { name: "BSA-4A" } },
  },
];

function makeMockPrisma() {
  return {
    studentProfile: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(mockStudent),
    },
    examAttempt: {
      findMany: vi.fn().mockResolvedValue(mockAttempts),
    },
  } as unknown as PrismaClient;
}

describe("buildStudentReport()", () => {
  let prisma: PrismaClient;

  beforeEach(() => {
    prisma = makeMockPrisma();
  });

  it("returns StudentReportData with meta, raw, analytics", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    const result = await buildStudentReport("student-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.meta.generatedBy).toBe("admin@school.edu");
    expect(result.raw.student.email).toBe("alice@school.edu");
    expect(result.raw.attempts).toHaveLength(3);
  });

  it("maps exam.class.name to attempt.exam.class string", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    const result = await buildStudentReport("student-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.attempts[0].exam.class).toBe("BSA-4A");
  });

  it("computes improving trend for rising percents", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    const result = await buildStudentReport("student-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.analytics.trend).toBe("improving");
  });

  it("queries studentProfile with the given studentId", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    await buildStudentReport("student-xyz", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect((prisma.studentProfile.findUniqueOrThrow as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "student-xyz" } })
    );
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/lib/admin/reports/__tests__/buildStudentReport.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create the implementation**

Create `src/lib/admin/reports/builders/buildStudentReport.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import type { StudentRaw, StudentReportData, ReportMeta } from "@/lib/admin/reports/types";
import { computeStudentAnalytics } from "@/lib/admin/reports/analytics/computeStudentAnalytics";

export function normalizeStudentRaw(
  studentRow: {
    studentNumber: string; firstName: string; lastName: string; yearLevel: number;
    user: { email: string };
  },
  attemptRows: {
    percent: number | null; passed: boolean | null; enteredAt: Date | null;
    exam: { title: string; passingPercent: number; class: { name: string } };
  }[]
): StudentRaw {
  return {
    student: {
      studentNumber: studentRow.studentNumber,
      firstName:     studentRow.firstName,
      lastName:      studentRow.lastName,
      yearLevel:     studentRow.yearLevel,
      email:         studentRow.user.email,
    },
    attempts: attemptRows.map((a) => ({
      percent:   a.percent,
      passed:    a.passed,
      enteredAt: a.enteredAt,
      exam: {
        title:          a.exam.title,
        passingPercent: a.exam.passingPercent,
        class:          a.exam.class.name,
      },
    })),
  };
}

export async function buildStudentReport(
  studentId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<StudentReportData> {
  const [studentRow, attemptRows] = await Promise.all([
    prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentId },
      include: { user: { select: { email: true } } },
    }),
    prisma.examAttempt.findMany({
      where:   { studentId, status: "SUBMITTED" },
      select: {
        percent:   true,
        passed:    true,
        enteredAt: true,
        exam: {
          select: {
            title:          true,
            passingPercent: true,
            class: { select: { name: true } },
          },
        },
      },
      orderBy: { enteredAt: "asc" },
    }),
  ]);

  const raw       = normalizeStudentRaw(studentRow as never, attemptRows as never);
  const analytics = computeStudentAnalytics(raw);

  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run src/lib/admin/reports/__tests__/buildStudentReport.test.ts
```

Expected: PASS (4/4)

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/builders/buildStudentReport.ts src/lib/admin/reports/__tests__/buildStudentReport.test.ts
git commit -m "feat(reports): add buildStudentReport with tests"
```

---

## Task 10: `ExamReportDocument` + `renderPdfExam`

**Files:**
- Create: `src/lib/admin/reports/renderers/pdf/documents/ExamReportDocument.tsx`
- Create: `src/lib/admin/reports/renderers/pdf/renderPdfExam.ts`

PDF rendering is visual — no unit tests. Correctness verified by generating a sample PDF and inspecting it manually after the route is wired up in Task 17.

- [ ] **Step 1: Create `ExamReportDocument.tsx`**

Create `src/lib/admin/reports/renderers/pdf/documents/ExamReportDocument.tsx`:

```tsx
import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { ExamReportData } from "@/lib/admin/reports/types";

const styles = StyleSheet.create({
  page:        { padding: 40, fontSize: 9, fontFamily: "Helvetica", color: "#1e293b" },
  title:       { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
  subtitle:    { fontSize: 10, color: "#64748b", marginBottom: 2 },
  section:     { marginBottom: 16 },
  sectionHead: { fontSize: 11, fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingBottom: 3, marginBottom: 6 },
  row:         { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#f1f5f9", paddingVertical: 3 },
  headRow:     { flexDirection: "row", fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingVertical: 3, backgroundColor: "#f8fafc" },
  cell:        { flex: 1, paddingRight: 4 },
  cell2:       { flex: 2, paddingRight: 4 },
  kpiRow:      { flexDirection: "row", marginBottom: 8 },
  kpi:         { flex: 1, backgroundColor: "#f8fafc", borderRadius: 4, padding: 8, marginRight: 6 },
  kpiLabel:    { fontSize: 8, color: "#64748b", marginBottom: 2 },
  kpiValue:    { fontSize: 14, fontWeight: "bold" },
  footer:      { position: "absolute", bottom: 24, left: 40, right: 40, fontSize: 8, color: "#94a3b8", flexDirection: "row", justifyContent: "space-between" },
});

function fmt(n: number | null, decimals = 1): string {
  return n !== null ? n.toFixed(decimals) : "—";
}

export function ExamReportDocument({ data }: { data: ExamReportData }) {
  const { raw, analytics, meta } = data;
  const { exam } = raw;
  const { stats } = analytics;
  const dateStr = meta.generatedAt.toISOString().slice(0, 10);

  return (
    <Document title={exam.title} author="Auditly">
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.section}>
          <Text style={styles.title}>{exam.title}</Text>
          <Text style={styles.subtitle}>{exam.class.code} — {exam.class.name}  ·  AY {exam.class.academicYear}</Text>
          <Text style={styles.subtitle}>Faculty: {exam.faculty.firstName} {exam.faculty.lastName}</Text>
          <Text style={styles.subtitle}>Passing Score: {exam.passingPercent}%  ·  Total Items: {exam.totalItems}</Text>
        </View>

        {/* KPIs */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>ATTEMPTS</Text>
            <Text style={styles.kpiValue}>{stats.attemptCount}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>PASS RATE</Text>
            <Text style={styles.kpiValue}>{fmt(stats.passRate)}%</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>AVG SCORE</Text>
            <Text style={styles.kpiValue}>{fmt(stats.avgPercent)}%</Text>
          </View>
          <View style={[styles.kpi, { marginRight: 0 }]}>
            <Text style={styles.kpiLabel}>PASSED / FAILED</Text>
            <Text style={styles.kpiValue}>{stats.passCount} / {stats.failCount}</Text>
          </View>
        </View>

        {/* Student Results */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Student Results</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell}>Student No.</Text>
            <Text style={styles.cell2}>Name</Text>
            <Text style={styles.cell}>Score</Text>
            <Text style={styles.cell}>%</Text>
            <Text style={styles.cell}>Status</Text>
            <Text style={styles.cell}>Insight</Text>
          </View>
          {raw.attempts.map((a, i) => {
            const badge = analytics.perAttempt.find(
              (p) => p.studentNumber === a.student.studentNumber
            )?.insightBadge;
            return (
              <View key={i} style={styles.row}>
                <Text style={styles.cell}>{a.student.studentNumber}</Text>
                <Text style={styles.cell2}>{a.student.lastName}, {a.student.firstName}</Text>
                <Text style={styles.cell}>{a.score ?? "—"}</Text>
                <Text style={styles.cell}>{fmt(a.percent)}%</Text>
                <Text style={styles.cell}>{a.passed === true ? "PASS" : a.passed === false ? "FAIL" : "—"}</Text>
                <Text style={styles.cell}>{badge ?? "—"}</Text>
              </View>
            );
          })}
        </View>

        {/* Item Analysis */}
        {raw.questions.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionHead}>Item Analysis</Text>
            <View style={styles.headRow}>
              <Text style={styles.cell}>Q#</Text>
              <Text style={styles.cell2}>Topic</Text>
              <Text style={styles.cell}>Difficulty</Text>
              <Text style={styles.cell}>Correct</Text>
              <Text style={styles.cell}>Total</Text>
              <Text style={styles.cell}>DI</Text>
            </View>
            {raw.questions.map((q, i) => {
              const qi = analytics.perQuestion.find((p) => p.number === q.number);
              return (
                <View key={i} style={styles.row}>
                  <Text style={styles.cell}>{q.number}</Text>
                  <Text style={styles.cell2}>{q.topic ?? "—"}</Text>
                  <Text style={styles.cell}>{q.aiDifficulty ?? "—"}</Text>
                  <Text style={styles.cell}>{q.correctCount}</Text>
                  <Text style={styles.cell}>{q.totalAnswers}</Text>
                  <Text style={styles.cell}>{qi ? qi.difficultyIndex.toFixed(2) : "—"}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text>Auditly — Confidential</Text>
          <Text>Generated {dateStr} by {meta.generatedBy}</Text>
        </View>
      </Page>
    </Document>
  );
}
```

- [ ] **Step 2: Create `renderPdfExam.ts`**

Create `src/lib/admin/reports/renderers/pdf/renderPdfExam.ts`:

```ts
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { ExamReportDocument } from "./documents/ExamReportDocument";
import type { ExamReportData, BufferResult } from "@/lib/admin/reports/types";

export async function renderPdfExam(data: ExamReportData): Promise<BufferResult> {
  const buffer = Buffer.from(
    await renderToBuffer(React.createElement(ExamReportDocument, { data }))
  );
  const date = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename:    `exam-report-${date}.pdf`,
  };
}
```

- [ ] **Step 3: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "renderPdfExam\|ExamReportDocument"
```

Expected: no output (no errors in these files).

- [ ] **Step 4: Commit**

```bash
git add src/lib/admin/reports/renderers/pdf/documents/ExamReportDocument.tsx src/lib/admin/reports/renderers/pdf/renderPdfExam.ts
git commit -m "feat(reports): add ExamReportDocument and renderPdfExam"
```

---

## Task 11: `ClassReportDocument` + `renderPdfClass`

**Files:**
- Create: `src/lib/admin/reports/renderers/pdf/documents/ClassReportDocument.tsx`
- Create: `src/lib/admin/reports/renderers/pdf/renderPdfClass.ts`

- [ ] **Step 1: Create `ClassReportDocument.tsx`**

Create `src/lib/admin/reports/renderers/pdf/documents/ClassReportDocument.tsx`:

```tsx
import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { ClassReportData } from "@/lib/admin/reports/types";

const styles = StyleSheet.create({
  page:        { padding: 40, fontSize: 9, fontFamily: "Helvetica", color: "#1e293b" },
  title:       { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
  subtitle:    { fontSize: 10, color: "#64748b", marginBottom: 2 },
  section:     { marginBottom: 16 },
  sectionHead: { fontSize: 11, fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingBottom: 3, marginBottom: 6 },
  row:         { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#f1f5f9", paddingVertical: 3 },
  headRow:     { flexDirection: "row", fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingVertical: 3 },
  cell:        { flex: 1, paddingRight: 4 },
  cell2:       { flex: 2, paddingRight: 4 },
  kpiRow:      { flexDirection: "row", marginBottom: 10 },
  kpi:         { flex: 1, backgroundColor: "#f8fafc", borderRadius: 4, padding: 8, marginRight: 6 },
  kpiLabel:    { fontSize: 8, color: "#64748b", marginBottom: 2 },
  kpiValue:    { fontSize: 14, fontWeight: "bold" },
  footer:      { position: "absolute", bottom: 24, left: 40, right: 40, fontSize: 8, color: "#94a3b8", flexDirection: "row", justifyContent: "space-between" },
});

function fmt(n: number | null, dec = 1) { return n !== null ? `${n.toFixed(dec)}%` : "—"; }

export function ClassReportDocument({ data }: { data: ClassReportData }) {
  const { raw, analytics, meta } = data;
  const { classStats } = analytics;
  const dateStr = meta.generatedAt.toISOString().slice(0, 10);

  return (
    <Document title={`${raw.class.code} Class Report`} author="Auditly">
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.section}>
          <Text style={styles.title}>{raw.class.name}</Text>
          <Text style={styles.subtitle}>{raw.class.code}  ·  AY {raw.class.academicYear}</Text>
          <Text style={styles.subtitle}>Faculty: {raw.class.faculty.firstName} {raw.class.faculty.lastName}</Text>
        </View>

        {/* KPIs */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>STUDENTS</Text>
            <Text style={styles.kpiValue}>{classStats.totalStudents}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>EXAMS</Text>
            <Text style={styles.kpiValue}>{classStats.totalExams}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>OVERALL PASS RATE</Text>
            <Text style={styles.kpiValue}>{fmt(classStats.overallPassRate)}</Text>
          </View>
          <View style={[styles.kpi, { marginRight: 0 }]}>
            <Text style={styles.kpiLabel}>AVG SCORE</Text>
            <Text style={styles.kpiValue}>{fmt(classStats.overallAvgPercent)}</Text>
          </View>
        </View>

        {/* Exam Summary */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Exam Summary</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell2}>Exam</Text>
            <Text style={styles.cell}>Pass Rate</Text>
            <Text style={styles.cell}>Avg Score</Text>
          </View>
          {raw.exams.map((exam, i) => {
            const ea = analytics.perExam.find((e) => e.id === exam.id);
            return (
              <View key={i} style={styles.row}>
                <Text style={styles.cell2}>{exam.title}</Text>
                <Text style={styles.cell}>{ea ? fmt(ea.passRate) : "—"}</Text>
                <Text style={styles.cell}>{ea ? fmt(ea.avgPercent) : "—"}</Text>
              </View>
            );
          })}
        </View>

        {/* Student Roster */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Student Performance</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell}>Student No.</Text>
            <Text style={styles.cell2}>Name</Text>
            <Text style={styles.cell}>Avg Score</Text>
            <Text style={styles.cell}>Passed</Text>
          </View>
          {raw.students.map((student, i) => {
            const sa = analytics.perStudent.find((s) => s.studentNumber === student.studentNumber);
            return (
              <View key={i} style={styles.row}>
                <Text style={styles.cell}>{student.studentNumber}</Text>
                <Text style={styles.cell2}>{student.lastName}, {student.firstName}</Text>
                <Text style={styles.cell}>{sa ? fmt(sa.avgPercent) : "—"}</Text>
                <Text style={styles.cell}>{sa?.passCount ?? 0} / {raw.exams.length}</Text>
              </View>
            );
          })}
        </View>

        <View style={styles.footer} fixed>
          <Text>Auditly — Confidential</Text>
          <Text>Generated {dateStr} by {meta.generatedBy}</Text>
        </View>
      </Page>
    </Document>
  );
}
```

- [ ] **Step 2: Create `renderPdfClass.ts`**

Create `src/lib/admin/reports/renderers/pdf/renderPdfClass.ts`:

```ts
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { ClassReportDocument } from "./documents/ClassReportDocument";
import type { ClassReportData, BufferResult } from "@/lib/admin/reports/types";

export async function renderPdfClass(data: ClassReportData): Promise<BufferResult> {
  const buffer = Buffer.from(
    await renderToBuffer(React.createElement(ClassReportDocument, { data }))
  );
  const date = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename:    `class-report-${date}.pdf`,
  };
}
```

- [ ] **Step 3: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "renderPdfClass\|ClassReportDocument"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/lib/admin/reports/renderers/pdf/documents/ClassReportDocument.tsx src/lib/admin/reports/renderers/pdf/renderPdfClass.ts
git commit -m "feat(reports): add ClassReportDocument and renderPdfClass"
```

---

## Task 12: `StudentReportDocument` + `renderPdfStudent`

**Files:**
- Create: `src/lib/admin/reports/renderers/pdf/documents/StudentReportDocument.tsx`
- Create: `src/lib/admin/reports/renderers/pdf/renderPdfStudent.ts`

- [ ] **Step 1: Create `StudentReportDocument.tsx`**

Create `src/lib/admin/reports/renderers/pdf/documents/StudentReportDocument.tsx`:

```tsx
import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { StudentReportData } from "@/lib/admin/reports/types";

const TREND_LABEL: Record<string, string> = {
  improving:        "Improving ↑",
  declining:        "Declining ↓",
  stable:           "Stable →",
  insufficient_data: "Insufficient Data",
};

const styles = StyleSheet.create({
  page:        { padding: 40, fontSize: 9, fontFamily: "Helvetica", color: "#1e293b" },
  title:       { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
  subtitle:    { fontSize: 10, color: "#64748b", marginBottom: 2 },
  section:     { marginBottom: 16 },
  sectionHead: { fontSize: 11, fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingBottom: 3, marginBottom: 6 },
  row:         { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#f1f5f9", paddingVertical: 3 },
  headRow:     { flexDirection: "row", fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingVertical: 3 },
  cell:        { flex: 1, paddingRight: 4 },
  cell2:       { flex: 2, paddingRight: 4 },
  kpiRow:      { flexDirection: "row", marginBottom: 10 },
  kpi:         { flex: 1, backgroundColor: "#f8fafc", borderRadius: 4, padding: 8, marginRight: 6 },
  kpiLabel:    { fontSize: 8, color: "#64748b", marginBottom: 2 },
  kpiValue:    { fontSize: 14, fontWeight: "bold" },
  footer:      { position: "absolute", bottom: 24, left: 40, right: 40, fontSize: 8, color: "#94a3b8", flexDirection: "row", justifyContent: "space-between" },
});

function fmt(n: number | null, dec = 1) { return n !== null ? `${n.toFixed(dec)}%` : "—"; }

export function StudentReportDocument({ data }: { data: StudentReportData }) {
  const { raw, analytics, meta } = data;
  const { student } = raw;
  const { stats, trend } = analytics;
  const dateStr = meta.generatedAt.toISOString().slice(0, 10);

  return (
    <Document title={`${student.lastName}, ${student.firstName} — Performance Report`} author="Auditly">
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.section}>
          <Text style={styles.title}>{student.lastName}, {student.firstName}</Text>
          <Text style={styles.subtitle}>Student No: {student.studentNumber}  ·  Year Level: {student.yearLevel}</Text>
          <Text style={styles.subtitle}>Email: {student.email}</Text>
        </View>

        {/* KPIs */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>EXAMS TAKEN</Text>
            <Text style={styles.kpiValue}>{stats.totalAttempts}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>PASSED</Text>
            <Text style={styles.kpiValue}>{stats.passCount}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>AVG SCORE</Text>
            <Text style={styles.kpiValue}>{fmt(stats.avgPercent)}</Text>
          </View>
          <View style={[styles.kpi, { marginRight: 0 }]}>
            <Text style={styles.kpiLabel}>TREND</Text>
            <Text style={styles.kpiValue}>{TREND_LABEL[trend] ?? trend}</Text>
          </View>
        </View>

        {/* Exam History */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Exam History (Chronological)</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell2}>Exam</Text>
            <Text style={styles.cell}>Class</Text>
            <Text style={styles.cell}>Score</Text>
            <Text style={styles.cell}>Status</Text>
          </View>
          {raw.attempts.map((a, i) => (
            <View key={i} style={styles.row}>
              <Text style={styles.cell2}>{a.exam.title}</Text>
              <Text style={styles.cell}>{a.exam.class}</Text>
              <Text style={styles.cell}>{fmt(a.percent)}</Text>
              <Text style={styles.cell}>{a.passed === true ? "PASS" : a.passed === false ? "FAIL" : "—"}</Text>
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text>Auditly — Confidential</Text>
          <Text>Generated {dateStr} by {meta.generatedBy}</Text>
        </View>
      </Page>
    </Document>
  );
}
```

- [ ] **Step 2: Create `renderPdfStudent.ts`**

Create `src/lib/admin/reports/renderers/pdf/renderPdfStudent.ts`:

```ts
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { StudentReportDocument } from "./documents/StudentReportDocument";
import type { StudentReportData, BufferResult } from "@/lib/admin/reports/types";

export async function renderPdfStudent(data: StudentReportData): Promise<BufferResult> {
  const buffer = Buffer.from(
    await renderToBuffer(React.createElement(StudentReportDocument, { data }))
  );
  const date = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename:    `student-report-${date}.pdf`,
  };
}
```

- [ ] **Step 3: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "renderPdfStudent\|StudentReportDocument"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/lib/admin/reports/renderers/pdf/documents/StudentReportDocument.tsx src/lib/admin/reports/renderers/pdf/renderPdfStudent.ts
git commit -m "feat(reports): add StudentReportDocument and renderPdfStudent"
```

---

## Task 13: `renderExcelExam` (3 sheets)

**Files:**
- Create: `src/lib/admin/reports/renderers/excel/renderExcelExam.ts`

Sheets: **Summary**, **Student Results**, **Item Analysis**

- [ ] **Step 1: Create the file**

Create `src/lib/admin/reports/renderers/excel/renderExcelExam.ts`:

```ts
import ExcelJS from "exceljs";
import type { ExamReportData, BufferResult } from "@/lib/admin/reports/types";

function fmt(n: number | null, dec = 1): string {
  return n !== null ? `${n.toFixed(dec)}%` : "";
}

function headerRow(ws: ExcelJS.Worksheet, values: string[]): void {
  const row = ws.addRow(values);
  row.eachCell((cell) => {
    cell.font      = { bold: true };
    cell.fill      = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.border    = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
    cell.alignment = { vertical: "middle" };
  });
}

export async function renderExcelExam(data: ExamReportData): Promise<BufferResult> {
  const { raw, analytics, meta } = data;
  const wb   = new ExcelJS.Workbook();
  wb.creator  = "Auditly";
  wb.created  = meta.generatedAt;
  const date  = meta.generatedAt.toISOString().slice(0, 10);

  // ── Sheet 1: Summary ──────────────────────────────────────────────────────
  const wsSummary = wb.addWorksheet("Summary");
  wsSummary.columns = [{ width: 24 }, { width: 28 }];
  const pairs: [string, string][] = [
    ["Exam Title",      raw.exam.title],
    ["Class",           `${raw.exam.class.code} — ${raw.exam.class.name}`],
    ["Academic Year",   raw.exam.class.academicYear],
    ["Faculty",         `${raw.exam.faculty.firstName} ${raw.exam.faculty.lastName}`],
    ["Total Items",     raw.exam.totalItems.toString()],
    ["Passing Score",   `${raw.exam.passingPercent}%`],
    ["Published At",    raw.exam.publishedAt ? raw.exam.publishedAt.toISOString().slice(0, 10) : "Not Published"],
    ["Attempts",        analytics.stats.attemptCount.toString()],
    ["Passed",          analytics.stats.passCount.toString()],
    ["Failed",          analytics.stats.failCount.toString()],
    ["Pass Rate",       fmt(analytics.stats.passRate)],
    ["Average Score",   fmt(analytics.stats.avgPercent)],
    ["Generated",       date],
    ["Generated By",    meta.generatedBy],
  ];
  pairs.forEach(([label, value]) => wsSummary.addRow([label, value]));

  // ── Sheet 2: Student Results ──────────────────────────────────────────────
  const wsStudents = wb.addWorksheet("Student Results");
  wsStudents.columns = [
    { key: "sn",      header: "Student No.",  width: 16 },
    { key: "last",    header: "Last Name",    width: 18 },
    { key: "first",   header: "First Name",   width: 18 },
    { key: "year",    header: "Year Level",   width: 12 },
    { key: "score",   header: "Score",        width: 10 },
    { key: "pct",     header: "Percent (%)",  width: 14 },
    { key: "status",  header: "Status",       width: 10 },
    { key: "insight", header: "Insight",      width: 14 },
  ];
  headerRow(wsStudents, ["Student No.", "Last Name", "First Name", "Year Level", "Score", "Percent (%)", "Status", "Insight"]);
  wsStudents.spliceRows(1, 1); // remove the default header row added by .columns; headerRow already added it

  // Re-add headers cleanly
  wsStudents.spliceRows(1, wsStudents.rowCount);
  headerRow(wsStudents, ["Student No.", "Last Name", "First Name", "Year Level", "Score", "Percent (%)", "Status", "Insight"]);

  raw.attempts.forEach((a) => {
    const badge = analytics.perAttempt.find((p) => p.studentNumber === a.student.studentNumber)?.insightBadge;
    wsStudents.addRow([
      a.student.studentNumber,
      a.student.lastName,
      a.student.firstName,
      a.student.yearLevel,
      a.score ?? "",
      a.percent ?? "",
      a.passed === true ? "PASS" : a.passed === false ? "FAIL" : "",
      badge ?? "",
    ]);
  });

  // ── Sheet 3: Item Analysis ────────────────────────────────────────────────
  const wsItems = wb.addWorksheet("Item Analysis");
  wsItems.spliceRows(1, wsItems.rowCount);
  headerRow(wsItems, ["Q#", "Topic", "Difficulty", "Correct", "Total", "Difficulty Index"]);
  raw.questions.forEach((q) => {
    const qi = analytics.perQuestion.find((p) => p.number === q.number);
    wsItems.addRow([
      q.number,
      q.topic ?? "",
      q.aiDifficulty ?? "",
      q.correctCount,
      q.totalAnswers,
      qi ? parseFloat(qi.difficultyIndex.toFixed(3)) : "",
    ]);
  });

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename:    `exam-report-${date}.xlsx`,
  };
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "renderExcelExam"
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add src/lib/admin/reports/renderers/excel/renderExcelExam.ts
git commit -m "feat(reports): add renderExcelExam with 3-sheet workbook"
```

---

## Task 14: `renderExcelClass` (4 sheets)

**Files:**
- Create: `src/lib/admin/reports/renderers/excel/renderExcelClass.ts`

Sheets: **Summary**, **Student Roster**, **Exam Results**, **Performance Matrix**

- [ ] **Step 1: Create the file**

Create `src/lib/admin/reports/renderers/excel/renderExcelClass.ts`:

```ts
import ExcelJS from "exceljs";
import type { ClassReportData, BufferResult } from "@/lib/admin/reports/types";

function fmt(n: number | null): string { return n !== null ? `${n.toFixed(1)}%` : ""; }

function headerRow(ws: ExcelJS.Worksheet, values: (string | number)[]): void {
  const row = ws.addRow(values);
  row.eachCell((cell) => {
    cell.font   = { bold: true };
    cell.fill   = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
  });
}

export async function renderExcelClass(data: ClassReportData): Promise<BufferResult> {
  const { raw, analytics, meta } = data;
  const wb  = new ExcelJS.Workbook();
  wb.creator = "Auditly";
  wb.created = meta.generatedAt;
  const date = meta.generatedAt.toISOString().slice(0, 10);

  // ── Sheet 1: Summary ──────────────────────────────────────────────────────
  const wsSummary = wb.addWorksheet("Summary");
  wsSummary.columns = [{ width: 24 }, { width: 28 }];
  [
    ["Class Name",         raw.class.name],
    ["Class Code",         raw.class.code],
    ["Academic Year",      raw.class.academicYear],
    ["Faculty",            `${raw.class.faculty.firstName} ${raw.class.faculty.lastName}`],
    ["Total Students",     analytics.classStats.totalStudents.toString()],
    ["Total Exams",        analytics.classStats.totalExams.toString()],
    ["Overall Pass Rate",  fmt(analytics.classStats.overallPassRate)],
    ["Overall Avg Score",  fmt(analytics.classStats.overallAvgPercent)],
    ["Generated",          date],
    ["Generated By",       meta.generatedBy],
  ].forEach(([label, value]) => wsSummary.addRow([label, value]));

  // ── Sheet 2: Student Roster ───────────────────────────────────────────────
  const wsRoster = wb.addWorksheet("Student Roster");
  wsRoster.spliceRows(1, wsRoster.rowCount);
  headerRow(wsRoster, ["Student No.", "Last Name", "First Name", "Year Level", "Avg Score (%)", "Exams Passed"]);
  raw.students.forEach((s) => {
    const sa = analytics.perStudent.find((p) => p.studentNumber === s.studentNumber);
    wsRoster.addRow([
      s.studentNumber,
      s.lastName,
      s.firstName,
      s.yearLevel,
      sa?.avgPercent ?? "",
      sa?.passCount ?? 0,
    ]);
  });

  // ── Sheet 3: Exam Results ─────────────────────────────────────────────────
  const wsExams = wb.addWorksheet("Exam Results");
  wsExams.spliceRows(1, wsExams.rowCount);
  headerRow(wsExams, ["Exam Title", "Passing Score (%)", "Pass Rate (%)", "Avg Score (%)"]);
  raw.exams.forEach((exam) => {
    const ea = analytics.perExam.find((e) => e.id === exam.id);
    wsExams.addRow([
      exam.title,
      exam.passingPercent,
      ea?.passRate ?? "",
      ea?.avgPercent ?? "",
    ]);
  });

  // ── Sheet 4: Performance Matrix ───────────────────────────────────────────
  const wsMatrix = wb.addWorksheet("Performance Matrix");
  wsMatrix.spliceRows(1, wsMatrix.rowCount);
  // Header: Student No. | Name | [exam1 score] | [exam2 score] | ...
  headerRow(wsMatrix, [
    "Student No.", "Name",
    ...raw.exams.map((e) => e.title),
  ]);
  raw.students.forEach((student) => {
    const examScores = raw.exams.map((exam) => {
      const attempt = raw.attempts.find(
        (a) => a.studentNumber === student.studentNumber && a.examId === exam.id
      );
      return attempt?.percent ?? "";
    });
    wsMatrix.addRow([
      student.studentNumber,
      `${student.lastName}, ${student.firstName}`,
      ...examScores,
    ]);
  });

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename:    `class-report-${date}.xlsx`,
  };
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "renderExcelClass"
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add src/lib/admin/reports/renderers/excel/renderExcelClass.ts
git commit -m "feat(reports): add renderExcelClass with 4-sheet workbook"
```

---

## Task 15: `renderExcelStudent` (2 sheets)

**Files:**
- Create: `src/lib/admin/reports/renderers/excel/renderExcelStudent.ts`

Sheets: **Profile**, **Exam History**

- [ ] **Step 1: Create the file**

Create `src/lib/admin/reports/renderers/excel/renderExcelStudent.ts`:

```ts
import ExcelJS from "exceljs";
import type { StudentReportData, BufferResult } from "@/lib/admin/reports/types";

const TREND_LABEL: Record<string, string> = {
  improving:        "Improving",
  declining:        "Declining",
  stable:           "Stable",
  insufficient_data: "Insufficient Data",
};

function headerRow(ws: ExcelJS.Worksheet, values: string[]): void {
  const row = ws.addRow(values);
  row.eachCell((cell) => {
    cell.font   = { bold: true };
    cell.fill   = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
  });
}

export async function renderExcelStudent(data: StudentReportData): Promise<BufferResult> {
  const { raw, analytics, meta } = data;
  const { student } = raw;
  const { stats, trend } = analytics;
  const wb   = new ExcelJS.Workbook();
  wb.creator  = "Auditly";
  wb.created  = meta.generatedAt;
  const date  = meta.generatedAt.toISOString().slice(0, 10);

  // ── Sheet 1: Profile ──────────────────────────────────────────────────────
  const wsProfile = wb.addWorksheet("Profile");
  wsProfile.columns = [{ width: 24 }, { width: 32 }];
  [
    ["Student Number", student.studentNumber],
    ["Last Name",      student.lastName],
    ["First Name",     student.firstName],
    ["Email",          student.email],
    ["Year Level",     student.yearLevel.toString()],
    ["Exams Taken",    stats.totalAttempts.toString()],
    ["Passed",         stats.passCount.toString()],
    ["Failed",         stats.failCount.toString()],
    ["Average Score",  stats.avgPercent !== null ? `${stats.avgPercent.toFixed(1)}%` : ""],
    ["Trend",          TREND_LABEL[trend] ?? trend],
    ["Generated",      date],
    ["Generated By",   meta.generatedBy],
  ].forEach(([label, value]) => wsProfile.addRow([label, value]));

  // ── Sheet 2: Exam History ─────────────────────────────────────────────────
  const wsHistory = wb.addWorksheet("Exam History");
  wsHistory.spliceRows(1, wsHistory.rowCount);
  headerRow(wsHistory, ["Exam", "Class", "Passing Score (%)", "Score (%)", "Status"]);
  raw.attempts.forEach((a) => {
    wsHistory.addRow([
      a.exam.title,
      a.exam.class,
      a.exam.passingPercent,
      a.percent ?? "",
      a.passed === true ? "PASS" : a.passed === false ? "FAIL" : "",
    ]);
  });

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename:    `student-report-${date}.xlsx`,
  };
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "renderExcelStudent"
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add src/lib/admin/reports/renderers/excel/renderExcelStudent.ts
git commit -m "feat(reports): add renderExcelStudent with 2-sheet workbook"
```

---

## Task 16: `registry.ts`

**Files:**
- Create: `src/lib/admin/reports/registry.ts`

- [ ] **Step 1: Create the registry**

Create `src/lib/admin/reports/registry.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import type {
  ExamReportData, ClassReportData, StudentReportData,
  BufferResult, ReportMeta,
} from "@/lib/admin/reports/types";

import { buildExamReport }    from "@/lib/admin/reports/builders/buildExamReport";
import { buildClassReport }   from "@/lib/admin/reports/builders/buildClassReport";
import { buildStudentReport } from "@/lib/admin/reports/builders/buildStudentReport";

import { renderPdfExam }     from "@/lib/admin/reports/renderers/pdf/renderPdfExam";
import { renderPdfClass }    from "@/lib/admin/reports/renderers/pdf/renderPdfClass";
import { renderPdfStudent }  from "@/lib/admin/reports/renderers/pdf/renderPdfStudent";

import { renderExcelExam }    from "@/lib/admin/reports/renderers/excel/renderExcelExam";
import { renderExcelClass }   from "@/lib/admin/reports/renderers/excel/renderExcelClass";
import { renderExcelStudent } from "@/lib/admin/reports/renderers/excel/renderExcelStudent";

// Each entry is typed with its specific TData — the `satisfies` keyword enforces this
// at definition time so mismatches are caught here, not at call sites.
interface ReportEntry<TData> {
  build: (id: string, meta: Omit<ReportMeta, "generatedAt">, prisma: PrismaClient) => Promise<TData>;
  pdf:   (data: TData) => Promise<BufferResult>;
  excel: (data: TData) => Promise<BufferResult>;
}

export const REPORT_REGISTRY = {
  exam:    { build: buildExamReport,    pdf: renderPdfExam,    excel: renderExcelExam    } satisfies ReportEntry<ExamReportData>,
  class:   { build: buildClassReport,   pdf: renderPdfClass,   excel: renderExcelClass   } satisfies ReportEntry<ClassReportData>,
  student: { build: buildStudentReport, pdf: renderPdfStudent, excel: renderExcelStudent } satisfies ReportEntry<StudentReportData>,
} as const;

export type ReportType   = keyof typeof REPORT_REGISTRY;
export type OutputFormat = "pdf" | "excel";
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep -i "registry"
```

Expected: no output. If TypeScript flags a `satisfies` mismatch, a builder or renderer has a wrong signature — fix it.

- [ ] **Step 3: Commit**

```bash
git add src/lib/admin/reports/registry.ts
git commit -m "feat(reports): add REPORT_REGISTRY wiring builders to renderers"
```

---

## Task 17: API route + end-to-end verification

**Files:**
- Create: `src/app/api/admin/reports/[type]/generate/route.ts`

- [ ] **Step 1: Create the route handler**

Create `src/app/api/admin/reports/[type]/generate/route.ts`:

```ts
// Force Node.js runtime — @react-pdf/renderer requires Node APIs not available in Edge
export const runtime = "nodejs";

import { type NextRequest } from "next/server";
import { getCurrentUser }   from "@/lib/session";
import { prisma }           from "@/lib/db";
import { logAudit, AuditAction } from "@/lib/audit";
import { REPORT_REGISTRY, type ReportType, type OutputFormat } from "@/lib/admin/reports/registry";

const VALID_TYPES   = ["exam", "class", "student"] as const;
const VALID_FORMATS = ["pdf", "excel"] as const;

export async function GET(
  req:      NextRequest,
  { params }: { params: { type: string } }
) {
  // Auth — admin only
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return new Response("Unauthorized", { status: 401 });
  }

  // Validate type
  if (!(VALID_TYPES as readonly string[]).includes(params.type)) {
    return new Response(`Unknown report type: ${params.type}`, { status: 400 });
  }

  // Validate format
  const format = req.nextUrl.searchParams.get("format");
  if (!format || !(VALID_FORMATS as readonly string[]).includes(format)) {
    return new Response("format must be pdf or excel", { status: 400 });
  }

  // Validate id
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return new Response("id is required", { status: 400 });
  }

  const ay   = req.nextUrl.searchParams.get("ay") ?? null;
  const meta = { generatedBy: user.email, academicYear: ay };
  const type = params.type as ReportType;
  const fmt  = format as OutputFormat;

  // Build — each entry is typed with its specific TData;
  // entry.build() and entry[fmt]() always receive/return the same type (enforced in registry.ts)
  const entry = REPORT_REGISTRY[type];
  let data;
  try {
    data = await entry.build(id, meta, prisma);
  } catch (err) {
    console.error(`[report] build failed for ${type}/${id}:`, err);
    return new Response("Report generation failed", { status: 500 });
  }

  let result;
  try {
    // The `as never` cast is the only escape hatch needed here. Type safety is
    // guaranteed at the registry level (satisfies ReportEntry<TData>); there is no
    // runtime risk of mismatched types.
    result = await (entry[fmt] as (d: typeof data) => Promise<{ buffer: Buffer; contentType: string; filename: string }>)(data);
  } catch (err) {
    console.error(`[report] render failed for ${type}/${id} as ${fmt}:`, err);
    return new Response("Render failed", { status: 500 });
  }

  // Fire-and-forget audit log
  logAudit({
    actorId:    user.id,
    actorEmail: user.email,
    actorRole:  user.role,
    action:     AuditAction.REPORT_GENERATED,
    entityType: "Report",
    entityId:   `${type}/${id}`,
    metadata:   { format: fmt, reportType: type, academicYear: ay },
  }).catch((err) => console.error("[audit] REPORT_GENERATED log failed:", err));

  return new Response(result.buffer, {
    headers: {
      "Content-Type":        result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
    },
  });
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1
```

Expected: only the pre-existing `OmrUploadModal.tsx(471,52)` error. No new errors.

- [ ] **Step 3: Run the full test suite**

```bash
npx vitest run
```

Expected: all analytics and builder tests pass. Count should be 12 more tests than before this feature (7 exam analytics + 5 class analytics + 6 student analytics + 4 build exam + 4 build class + 4 build student = more; verify none regress).

- [ ] **Step 4: Smoke test the endpoint manually**

Start the dev server:

```bash
npx next dev
```

Then in a browser (logged in as admin), navigate to:

```
http://localhost:3000/api/admin/reports/exam/generate?format=pdf&id=<any-exam-id>
```

Expected: browser prompts to download `exam-report-YYYY-MM-DD.pdf`. Open it — it should show the exam title, KPI row, student table, and item analysis table.

Repeat with `format=excel` and verify the `.xlsx` opens with 3 sheets in Excel/Sheets.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/admin/reports/[type]/generate/route.ts
git commit -m "feat(reports): add GET /api/admin/reports/[type]/generate route"
```

---

## Self-Review

**Spec coverage:**
- ✅ `buildExamReport`, `buildClassReport`, `buildStudentReport` with explicit query boundaries — Tasks 7, 8, 9
- ✅ `ExamRaw`, `ClassRaw`, `StudentRaw` (raw layer) + `ExamAnalytics`, `ClassAnalytics`, `StudentAnalytics` (analytics layer) — Task 2
- ✅ `computeExamAnalytics`, `computeClassAnalytics`, `computeStudentAnalytics` as exported pure functions (Phase 3.3 reuse) — Tasks 4, 5, 6
- ✅ `renderPdfExam/Class/Student` with typed signatures (no runtime casting) — Tasks 10, 11, 12
- ✅ `renderExcelExam/Class/Student` with correct sheet layouts — Tasks 13, 14, 15
- ✅ `REPORT_REGISTRY` with `satisfies ReportEntry<T>` type safety — Task 16
- ✅ `GET /api/admin/reports/[type]/generate?format=pdf|excel&id=` — Task 17
- ✅ VALID_TYPES + VALID_FORMATS allowlist validation — Task 17
- ✅ `REPORT_GENERATED` added to `AuditAction`, fire-and-forget in route — Tasks 3, 17
- ✅ `correctChoice` and `passwordHash` never fetched (not in any select/include) — Tasks 7, 8, 9
- ✅ `export const runtime = "nodejs"` on route — Task 17
- ✅ `transpilePackages: ['@react-pdf/renderer']` in Next.js config — Task 1
- ✅ `ClassRaw.attempts.studentNumber` normalized from Prisma ID in `normalizeClassRaw` — Task 8
- ✅ TDD for all analytics compute functions and all builders (no rendering unit tests per spec) — Tasks 4–9

**Type consistency check:**
- `ExamRaw.exam.class.academicYear` is `string` (label) throughout — `normalizeExamRaw` extracts `.academicYear.label` ✅
- `ClassRaw.attempts.studentNumber` used in `computeClassAnalytics.perStudent` matching ✅
- `BufferResult` shape (`buffer`, `contentType`, `filename`) consistent across all 6 renderers ✅
- `AuditAction.REPORT_GENERATED` added in Task 3, consumed in Task 17 ✅
