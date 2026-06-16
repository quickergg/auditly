# Admin Analytics & Reporting — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two new dashboard KPI cards and two histograms to `/admin`, plus a new `/admin/reports` page with four CSV export endpoints backed by isolated exporter functions.

**Architecture:** Pure exporter functions in `src/lib/admin/exports/` accept a Prisma client and return `{ csv, filename }` — no HTTP coupling. A thin dynamic route handler at `/api/admin/exports/[type]` handles auth, type validation, and streaming. The `/admin/reports` page is a static server component with anchor links (no `download` attribute — server controls filename via `Content-Disposition`). Dashboard additions extend `admin/page.tsx` with new Promise.all entries and new JSX sections.

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma 5 / SQLite, Tailwind CSS, Vitest

---

## File Map

**Create:**
- `src/lib/admin/exports/toCsv.ts` — CSV serialization (pure function, no deps)
- `src/lib/admin/exports/exportStudents.ts` — students exporter
- `src/lib/admin/exports/exportFaculty.ts` — faculty exporter
- `src/lib/admin/exports/exportExams.ts` — exams exporter
- `src/lib/admin/exports/exportAttempts.ts` — attempts exporter
- `src/lib/__tests__/admin-exports.test.ts` — Vitest unit tests for all of the above
- `src/app/api/admin/exports/[type]/route.ts` — thin dynamic route handler
- `src/app/(admin)/admin/reports/page.tsx` — reports download page

**Modify:**
- `src/app/(admin)/admin/AdminNav.tsx` — add "Reports" nav link
- `src/app/(admin)/admin/page.tsx` — add 2 KPI stat cards + 2 histogram cards

---

## Task 1: `toCsv` utility (TDD)

**Files:**
- Create: `src/lib/admin/exports/toCsv.ts`
- Create: `src/lib/__tests__/admin-exports.test.ts`

- [ ] **Step 1: Write failing tests for `toCsv`**

Create `src/lib/__tests__/admin-exports.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { toCsv } from "@/lib/admin/exports/toCsv";

describe("toCsv()", () => {
  it("produces header + data rows joined by newlines", () => {
    const result = toCsv(["Name", "Age"], [["Alice", "30"]]);
    expect(result).toBe("Name,Age\nAlice,30");
  });

  it("wraps fields containing commas in double quotes", () => {
    const result = toCsv(["Title"], [["Hello, World"]]);
    expect(result).toBe('Title\n"Hello, World"');
  });

  it("escapes internal double quotes by doubling them", () => {
    const result = toCsv(["Quote"], [['He said "hi"']]);
    expect(result).toBe('Quote\n"He said ""hi"""');
  });

  it("wraps fields containing newlines in double quotes", () => {
    const result = toCsv(["Text"], [["line1\nline2"]]);
    expect(result).toBe('Text\n"line1\nline2"');
  });

  it("returns only the header row when rows array is empty", () => {
    const result = toCsv(["A", "B"], []);
    expect(result).toBe("A,B");
  });

  it("preserves empty string fields as empty cells (no quotes)", () => {
    const result = toCsv(["A", "B"], [["", "val"]]);
    expect(result).toBe(",val");
  });

  it("handles multiple rows", () => {
    const result = toCsv(["X"], [["a"], ["b"], ["c"]]);
    expect(result).toBe("X\na\nb\nc");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 7 failures — `toCsv` not found.

- [ ] **Step 3: Implement `toCsv`**

Create `src/lib/admin/exports/toCsv.ts`:

```ts
function escapeField(val: string): string {
  if (val.includes(",") || val.includes('"') || val.includes("\n")) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function toCsv(headers: string[], rows: string[][]): string {
  const allRows = [headers, ...rows];
  return allRows.map((row) => row.map(escapeField).join(",")).join("\n");
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 7/7 PASS.

- [ ] **Step 5: Commit**

```
git add src/lib/admin/exports/toCsv.ts src/lib/__tests__/admin-exports.test.ts
git commit -m "feat(admin): add toCsv utility with unit tests"
```

---

## Task 2: `exportStudents` (TDD)

**Files:**
- Create: `src/lib/admin/exports/exportStudents.ts`
- Modify: `src/lib/__tests__/admin-exports.test.ts`

- [ ] **Step 1: Add failing tests for `exportStudents`**

Append to `src/lib/__tests__/admin-exports.test.ts`:

```ts
import { vi } from "vitest";
import { exportStudents } from "@/lib/admin/exports/exportStudents";
import type { PrismaClient } from "@prisma/client";

// ── exportStudents ────────────────────────────────────────────────────────────

function makeMockPrismaStudents(rows: object[]) {
  return {
    studentProfile: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const studentRow = {
  studentNumber: "S001",
  firstName: "Ana",
  lastName: "Reyes",
  yearLevel: 2,
  user: { email: "ana@school.edu", createdAt: new Date("2024-01-15") },
  attempts: [
    { percent: 80, passed: true },
    { percent: 60, passed: false },
  ],
};

describe("exportStudents()", () => {
  it("returns a filename starting with students_", async () => {
    const prisma = makeMockPrismaStudents([studentRow]);
    const { filename } = await exportStudents(prisma);
    expect(filename).toMatch(/^students_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaStudents([studentRow]);
    const { csv } = await exportStudents(prisma);
    const firstLine = csv.split("\n")[0];
    expect(firstLine).toContain("Student Number");
    expect(firstLine).toContain("Average Score (%)");
  });

  it("one data row per student", async () => {
    const prisma = makeMockPrismaStudents([studentRow, studentRow]);
    const { csv } = await exportStudents(prisma);
    expect(csv.split("\n")).toHaveLength(3); // header + 2 rows
  });

  it("aggregates pass/fail counts correctly", async () => {
    const prisma = makeMockPrismaStudents([studentRow]);
    const { csv } = await exportStudents(prisma);
    const dataLine = csv.split("\n")[1];
    expect(dataLine).toContain("1"); // pass count
  });

  it("leaves average score blank for students with zero attempts", async () => {
    const noAttempts = { ...studentRow, attempts: [] };
    const prisma = makeMockPrismaStudents([noAttempts]);
    const { csv } = await exportStudents(prisma);
    const fields = csv.split("\n")[1].split(",");
    // Average Score (%) is column index 6 — should be empty
    expect(fields[6]).toBe("");
  });

  it("returns header-only CSV when no students exist", async () => {
    const prisma = makeMockPrismaStudents([]);
    const { csv } = await exportStudents(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 6 new failures — `exportStudents` not found.

- [ ] **Step 3: Implement `exportStudents`**

Create `src/lib/admin/exports/exportStudents.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportStudents(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  const students = await prisma.studentProfile.findMany({
    include: {
      user: true,
      attempts: {
        where: { status: "SUBMITTED", percent: { not: null } },
        select: { percent: true, passed: true },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  const headers = [
    "Student Number",
    "First Name",
    "Last Name",
    "Email",
    "Year Level",
    "Exams Taken",
    "Average Score (%)",
    "Pass Count",
    "Fail Count",
    "Account Created",
  ];

  const rows = students.map((s) => {
    const examsTaken = s.attempts.length;
    const passCount = s.attempts.filter((a) => a.passed === true).length;
    const failCount = s.attempts.filter((a) => a.passed === false).length;
    const avgScore =
      examsTaken === 0
        ? ""
        : (
            s.attempts.reduce((sum, a) => sum + (a.percent ?? 0), 0) /
            examsTaken
          ).toFixed(1);

    return [
      s.studentNumber,
      s.firstName,
      s.lastName,
      s.user.email,
      s.yearLevel.toString(),
      examsTaken.toString(),
      avgScore,
      passCount.toString(),
      failCount.toString(),
      s.user.createdAt.toISOString().slice(0, 10),
    ];
  });

  return { csv: toCsv(headers, rows), filename: `students_${today}.csv` };
}
```

- [ ] **Step 4: Run all tests**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 13/13 PASS.

- [ ] **Step 5: Commit**

```
git add src/lib/admin/exports/exportStudents.ts src/lib/__tests__/admin-exports.test.ts
git commit -m "feat(admin): add exportStudents with TDD"
```

---

## Task 3: `exportFaculty` (TDD)

**Files:**
- Create: `src/lib/admin/exports/exportFaculty.ts`
- Modify: `src/lib/__tests__/admin-exports.test.ts`

- [ ] **Step 1: Add failing tests for `exportFaculty`**

Append to `src/lib/__tests__/admin-exports.test.ts`:

```ts
import { exportFaculty } from "@/lib/admin/exports/exportFaculty";

function makeMockPrismaFaculty(rows: object[]) {
  return {
    facultyProfile: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const facultyRow = {
  employeeId: "F001",
  firstName: "Jose",
  lastName: "Cruz",
  user: { email: "jose@school.edu", createdAt: new Date("2023-08-01") },
  classes: [
    {
      exams: [{ id: "e1" }, { id: "e2" }],
      enrollments: [{ studentId: "s1" }, { studentId: "s2" }],
    },
    {
      exams: [{ id: "e3" }],
      enrollments: [{ studentId: "s2" }, { studentId: "s3" }],
    },
  ],
};

describe("exportFaculty()", () => {
  it("returns a filename starting with faculty_", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { filename } = await exportFaculty(prisma);
    expect(filename).toMatch(/^faculty_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { csv } = await exportFaculty(prisma);
    expect(csv.split("\n")[0]).toContain("Employee ID");
    expect(csv.split("\n")[0]).toContain("Students Handled");
  });

  it("counts exams across all classes", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { csv } = await exportFaculty(prisma);
    // facultyRow has 2 + 1 = 3 exams
    expect(csv.split("\n")[1]).toContain("3");
  });

  it("deduplicates students across classes", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { csv } = await exportFaculty(prisma);
    // s1, s2, s3 — s2 appears in both classes but counted once
    const fields = csv.split("\n")[1].split(",");
    // Students Handled is column index 6
    expect(fields[6]).toBe("3");
  });

  it("returns header-only CSV when no faculty exist", async () => {
    const prisma = makeMockPrismaFaculty([]);
    const { csv } = await exportFaculty(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 5 new failures.

- [ ] **Step 3: Implement `exportFaculty`**

Create `src/lib/admin/exports/exportFaculty.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportFaculty(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  const faculty = await prisma.facultyProfile.findMany({
    include: {
      user: true,
      classes: {
        include: {
          exams: { select: { id: true } },
          enrollments: { select: { studentId: true } },
        },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  const headers = [
    "Employee ID",
    "First Name",
    "Last Name",
    "Email",
    "Classes Count",
    "Exams Created",
    "Students Handled",
    "Account Created",
  ];

  const rows = faculty.map((f) => {
    const classCount = f.classes.length;
    const examCount = f.classes.reduce((sum, c) => sum + c.exams.length, 0);
    const studentIds = new Set(
      f.classes.flatMap((c) => c.enrollments.map((e) => e.studentId))
    );

    return [
      f.employeeId,
      f.firstName,
      f.lastName,
      f.user.email,
      classCount.toString(),
      examCount.toString(),
      studentIds.size.toString(),
      f.user.createdAt.toISOString().slice(0, 10),
    ];
  });

  return { csv: toCsv(headers, rows), filename: `faculty_${today}.csv` };
}
```

- [ ] **Step 4: Run all tests**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 18/18 PASS.

- [ ] **Step 5: Commit**

```
git add src/lib/admin/exports/exportFaculty.ts src/lib/__tests__/admin-exports.test.ts
git commit -m "feat(admin): add exportFaculty with TDD"
```

---

## Task 4: `exportExams` (TDD)

**Files:**
- Create: `src/lib/admin/exports/exportExams.ts`
- Modify: `src/lib/__tests__/admin-exports.test.ts`

- [ ] **Step 1: Add failing tests for `exportExams`**

Append to `src/lib/__tests__/admin-exports.test.ts`:

```ts
import { exportExams } from "@/lib/admin/exports/exportExams";

function makeMockPrismaExams(rows: object[]) {
  return {
    exam: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const examRow = {
  title: "Midterm Exam",
  totalItems: 50,
  passingPercent: 75,
  resultsPublished: true,
  createdAt: new Date("2025-03-10"),
  class: {
    code: "CS101",
    faculty: { firstName: "Ana", lastName: "Santos" },
  },
  attempts: [
    { percent: 80 },
    { percent: 60 },
    { percent: 90 },
  ],
};

describe("exportExams()", () => {
  it("returns a filename starting with exams_", async () => {
    const prisma = makeMockPrismaExams([examRow]);
    const { filename } = await exportExams(prisma);
    expect(filename).toMatch(/^exams_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaExams([examRow]);
    const { csv } = await exportExams(prisma);
    expect(csv.split("\n")[0]).toContain("Title");
    expect(csv.split("\n")[0]).toContain("Results Published");
  });

  it("computes average score across attempts", async () => {
    const prisma = makeMockPrismaExams([examRow]);
    const { csv } = await exportExams(prisma);
    // (80 + 60 + 90) / 3 = 76.7
    expect(csv.split("\n")[1]).toContain("76.7");
  });

  it("leaves average score blank for exams with zero attempts", async () => {
    const noAttempts = { ...examRow, attempts: [] };
    const prisma = makeMockPrismaExams([noAttempts]);
    const { csv } = await exportExams(prisma);
    const fields = csv.split("\n")[1].split(",");
    // Average Score (%) is column index 7
    expect(fields[7]).toBe("");
  });

  it("formats resultsPublished as Yes / No", async () => {
    const unpublished = { ...examRow, resultsPublished: false };
    const prisma = makeMockPrismaExams([unpublished]);
    const { csv } = await exportExams(prisma);
    expect(csv.split("\n")[1]).toContain("No");
  });

  it("returns header-only CSV when no exams exist", async () => {
    const prisma = makeMockPrismaExams([]);
    const { csv } = await exportExams(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 6 new failures.

- [ ] **Step 3: Implement `exportExams`**

Create `src/lib/admin/exports/exportExams.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportExams(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  const exams = await prisma.exam.findMany({
    include: {
      class: { include: { faculty: true } },
      attempts: {
        where: { status: "SUBMITTED", percent: { not: null } },
        select: { percent: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const headers = [
    "Title",
    "Class Code",
    "Faculty Name",
    "Total Items",
    "Passing %",
    "Attempt Count",
    "Results Published",
    "Average Score (%)",
    "Created Date",
  ];

  const rows = exams.map((e) => {
    const attemptCount = e.attempts.length;
    const avgScore =
      attemptCount === 0
        ? ""
        : (
            e.attempts.reduce((sum, a) => sum + (a.percent ?? 0), 0) /
            attemptCount
          ).toFixed(1);

    return [
      e.title,
      e.class.code,
      `${e.class.faculty.firstName} ${e.class.faculty.lastName}`,
      e.totalItems.toString(),
      e.passingPercent.toString(),
      attemptCount.toString(),
      e.resultsPublished ? "Yes" : "No",
      avgScore,
      e.createdAt.toISOString().slice(0, 10),
    ];
  });

  return { csv: toCsv(headers, rows), filename: `exams_${today}.csv` };
}
```

- [ ] **Step 4: Run all tests**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 24/24 PASS.

- [ ] **Step 5: Commit**

```
git add src/lib/admin/exports/exportExams.ts src/lib/__tests__/admin-exports.test.ts
git commit -m "feat(admin): add exportExams with TDD"
```

---

## Task 5: `exportAttempts` (TDD)

**Files:**
- Create: `src/lib/admin/exports/exportAttempts.ts`
- Modify: `src/lib/__tests__/admin-exports.test.ts`

- [ ] **Step 1: Add failing tests for `exportAttempts`**

Append to `src/lib/__tests__/admin-exports.test.ts`:

```ts
import { exportAttempts } from "@/lib/admin/exports/exportAttempts";

function makeMockPrismaAttempts(rows: object[]) {
  return {
    examAttempt: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const attemptRow = {
  score: 38,
  percent: 76.0,
  passed: true,
  enteredAt: new Date("2025-04-01"),
  student: { studentNumber: "S001", firstName: "Ana", lastName: "Reyes" },
  exam: {
    title: "Midterm",
    resultsPublished: true,
    class: { code: "CS101" },
  },
  enteredBy: { firstName: "Jose", lastName: "Cruz" },
};

describe("exportAttempts()", () => {
  it("returns a filename starting with attempts_", async () => {
    const prisma = makeMockPrismaAttempts([attemptRow]);
    const { filename } = await exportAttempts(prisma);
    expect(filename).toMatch(/^attempts_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaAttempts([attemptRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[0]).toContain("Student Number");
    expect(csv.split("\n")[0]).toContain("Encoded By");
  });

  it("formats passed=true as 'Pass'", async () => {
    const prisma = makeMockPrismaAttempts([attemptRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[1]).toContain("Pass");
  });

  it("formats passed=false as 'Fail'", async () => {
    const failRow = { ...attemptRow, passed: false };
    const prisma = makeMockPrismaAttempts([failRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[1]).toContain("Fail");
  });

  it("formats passed=null as '—'", async () => {
    const nullRow = { ...attemptRow, passed: null };
    const prisma = makeMockPrismaAttempts([nullRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[1]).toContain("—");
  });

  it("formats null enteredBy as '—'", async () => {
    const noEncoder = { ...attemptRow, enteredBy: null };
    const prisma = makeMockPrismaAttempts([noEncoder]);
    const { csv } = await exportAttempts(prisma);
    // Column index 9 = Encoded By
    const fields = csv.split("\n")[1].split(",");
    expect(fields[9]).toBe("—");
  });

  it("returns header-only CSV when no attempts exist", async () => {
    const prisma = makeMockPrismaAttempts([]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 7 new failures.

- [ ] **Step 3: Implement `exportAttempts`**

Create `src/lib/admin/exports/exportAttempts.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportAttempts(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  // "All final-state attempts" — currently SUBMITTED.
  // If new final states (GRADED, REVISED) are introduced in Phase 2,
  // expand this filter rather than adding a new exporter.
  const attempts = await prisma.examAttempt.findMany({
    where: { status: "SUBMITTED" },
    include: {
      student: true,
      exam: { include: { class: true } },
      enteredBy: true,
    },
    orderBy: { enteredAt: "desc" },
  });

  const headers = [
    "Student Number",
    "Student Name",
    "Exam Title",
    "Class Code",
    "Score",
    "Percentage",
    "Pass / Fail",
    "Results Published",
    "Encoded Date",
    "Encoded By",
  ];

  const rows = attempts.map((a) => {
    const passLabel =
      a.passed === true ? "Pass" : a.passed === false ? "Fail" : "—";

    return [
      a.student.studentNumber,
      `${a.student.firstName} ${a.student.lastName}`,
      a.exam.title,
      a.exam.class.code,
      a.score?.toString() ?? "—",
      a.percent != null ? a.percent.toFixed(1) : "—",
      passLabel,
      a.exam.resultsPublished ? "Yes" : "No",
      a.enteredAt ? a.enteredAt.toISOString().slice(0, 10) : "—",
      a.enteredBy
        ? `${a.enteredBy.firstName} ${a.enteredBy.lastName}`
        : "—",
    ];
  });

  return { csv: toCsv(headers, rows), filename: `attempts_${today}.csv` };
}
```

- [ ] **Step 4: Run all tests**

```
npx vitest run src/lib/__tests__/admin-exports.test.ts
```

Expected: 31/31 PASS.

- [ ] **Step 5: Run full test suite to catch regressions**

```
npx vitest run
```

Expected: all previously passing tests still pass.

- [ ] **Step 6: Commit**

```
git add src/lib/admin/exports/exportAttempts.ts src/lib/__tests__/admin-exports.test.ts
git commit -m "feat(admin): add exportAttempts with TDD"
```

---

## Task 6: Export API Route

**Files:**
- Create: `src/app/api/admin/exports/[type]/route.ts`

No tests for this task — the route is a thin switch with no logic. Auth and routing are integration concerns.

- [ ] **Step 1: Create the route handler**

Create `src/app/api/admin/exports/[type]/route.ts`:

```ts
import { type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { exportStudents } from "@/lib/admin/exports/exportStudents";
import { exportFaculty } from "@/lib/admin/exports/exportFaculty";
import { exportExams } from "@/lib/admin/exports/exportExams";
import { exportAttempts } from "@/lib/admin/exports/exportAttempts";

// Disable all caching — each request is a fresh database read of sensitive data.
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = ["students", "faculty", "exams", "attempts"] as const;
type ExportType = (typeof ALLOWED_TYPES)[number];

export async function GET(
  _req: NextRequest,
  { params }: { params: { type: string } }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!(ALLOWED_TYPES as readonly string[]).includes(params.type)) {
    return new Response(`Unknown export type: ${params.type}`, { status: 400 });
  }

  const type = params.type as ExportType;

  const exporters: Record<
    ExportType,
    () => Promise<{ csv: string; filename: string }>
  > = {
    students: () => exportStudents(prisma),
    faculty:  () => exportFaculty(prisma),
    exams:    () => exportExams(prisma),
    attempts: () => exportAttempts(prisma),
  };

  const { csv, filename } = await exporters[type]();

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
```

- [ ] **Step 2: Verify TypeScript compiles without errors**

```
npx tsc --noEmit 2>&1 | grep -v "\.next"
```

Expected: no errors in the new route file.

- [ ] **Step 3: Commit**

```
git add src/app/api/admin/exports/
git commit -m "feat(admin): add /api/admin/exports/[type] route handler"
```

---

## Task 7: Reports Page + AdminNav Link

**Files:**
- Create: `src/app/(admin)/admin/reports/page.tsx`
- Modify: `src/app/(admin)/admin/AdminNav.tsx`

- [ ] **Step 1: Create the reports page**

Create `src/app/(admin)/admin/reports/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";

const EXPORTS = [
  {
    type: "students",
    title: "Students",
    description:
      "All student accounts with exam statistics — exams taken, average score, pass and fail counts.",
  },
  {
    type: "faculty",
    title: "Faculty",
    description:
      "All faculty accounts with class counts, exams created, and distinct students handled.",
  },
  {
    type: "exams",
    title: "Exams",
    description:
      "All exams across all classes with attempt counts, average scores, and publish status.",
  },
  {
    type: "attempts",
    title: "Attempts",
    description:
      "All final submitted attempt records with scores, pass/fail status, and encoding details.",
  },
] as const;

export default async function AdminReportsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="page-title">Admin Reports</h1>
        <p className="body-text mt-1">
          Download full-dataset CSVs for institutional records. All exports
          reflect current database state.
        </p>
      </div>

      <div className="space-y-3">
        {EXPORTS.map((exp) => (
          <Card key={exp.type}>
            <CardBody className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800 dark:text-zinc-100">
                  {exp.title}
                </p>
                <p className="caption-text mt-0.5">{exp.description}</p>
              </div>
              <a
                href={`/api/admin/exports/${exp.type}`}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white text-sm font-medium px-4 py-2 transition-colors"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
                Download CSV
              </a>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add Reports link to AdminNav**

Open `src/app/(admin)/admin/AdminNav.tsx`. Replace the `links` array:

```ts
const links = [
  { href: "/admin",                label: "Dashboard",      exact: true  },
  { href: "/admin/users",          label: "Users",          exact: false },
  { href: "/admin/academic-years", label: "Academic Years", exact: false },
  { href: "/admin/reports",        label: "Reports",        exact: false },
];
```

- [ ] **Step 3: Verify TypeScript compiles**

```
npx tsc --noEmit 2>&1 | grep -v "\.next"
```

Expected: no errors.

- [ ] **Step 4: Commit**

```
git add src/app/(admin)/admin/reports/ src/app/(admin)/admin/AdminNav.tsx
git commit -m "feat(admin): add /admin/reports page with 4 CSV download cards"
```

---

## Task 8: Dashboard — 2 New KPI Cards + 2 Histograms

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

This task rewrites the data-fetching block and adds new JSX. Read the current file carefully before editing — positions matter because we are extending `Promise.all` and adding two new JSX sections.

- [ ] **Step 1: Extend the `Promise.all` with four new queries**

In `src/app/(admin)/admin/page.tsx`, replace the entire `Promise.all` destructuring block (lines 26–71) with:

```ts
  const [
    facultyCount,
    studentCount,
    classCount,
    examCount,
    pendingCount,
    publishedAttemptsCount,
    publishedPassingTotal,
    publishedPassingPassed,
    submittedAttempts,
    activeYear,
    examGroups,
    allClasses,
    examsWithNoQuestions,
    classesWithNoExams,
    recentSubmissions,
  ] = await Promise.all([
    prisma.user.count({ where: { role: "FACULTY" } }),
    prisma.user.count({ where: { role: "STUDENT" } }),
    prisma.class.count(),
    prisma.exam.count(),
    prisma.examAttempt.count({ where: { status: "SUBMITTED" } }),

    // Published Results Count: final attempts whose results are student-visible
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", exam: { resultsPublished: true } },
    }),

    // For global passing rate — total final attempts with a recorded percent
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", percent: { not: null } },
    }),

    // For global passing rate — count of those that passed
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", percent: { not: null }, passed: true },
    }),

    // Shared base for both histograms — loaded once, used twice
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", percent: { not: null } },
      select: { percent: true, passed: true },
    }),

    prisma.academicYear.findFirst({ where: { isActive: true } }),
    prisma.exam.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.class.findMany({
      select: {
        faculty: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { exams: true } },
      },
    }),
    prisma.exam.count({ where: { status: "PUBLISHED", questions: { none: {} } } }),
    prisma.class.count({ where: { exams: { none: {} } } }),
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED" },
      orderBy: { enteredAt: "desc" },
      take: 5,
      select: {
        id: true,
        percent: true,
        enteredAt: true,
        student: { select: { firstName: true, lastName: true } },
        exam: {
          select: {
            title: true,
            class: { select: { code: true } },
          },
        },
      },
    }),
  ]);
```

- [ ] **Step 2: Add derived histogram computations**

After the `facultyActivity` derivation block (after line 83 in the original file — i.e., after `const facultyActivity = ...`), add:

```ts
  // Passing Rate — null when no data (avoids NaN in UI)
  const publishedPassingRate =
    publishedPassingTotal === 0
      ? null
      : Math.round((publishedPassingPassed / publishedPassingTotal) * 100);

  // Pass/Fail histogram
  const pfPassCount = submittedAttempts.filter((a) => a.passed === true).length;
  const pfFailCount = submittedAttempts.filter((a) => a.passed === false).length;
  const pfTotal = pfPassCount + pfFailCount;

  // Score distribution — five fixed bands
  const scoreBands = [
    { label: "0–20%",    min: 0,  max: 20  },
    { label: "21–40%",   min: 21, max: 40  },
    { label: "41–60%",   min: 41, max: 60  },
    { label: "61–80%",   min: 61, max: 80  },
    { label: "81–100%",  min: 81, max: 100 },
  ].map(({ label, min, max }) => ({
    label,
    count: submittedAttempts.filter(
      (a) => (a.percent ?? 0) >= min && (a.percent ?? 0) <= max
    ).length,
  }));
  const maxBandCount = Math.max(...scoreBands.map((b) => b.count), 1);
```

- [ ] **Step 3: Extend the stat card grid to include the two new KPI cards**

Find the opening `{/* Row 1: 5 stat cards */}` div. Change the outer div class from:
```tsx
<div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
```
to:
```tsx
<div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
```

Change the hero card's responsive class from:
```tsx
<div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
```
to:
```tsx
<div className="col-span-2 sm:col-span-2 xl:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
```

Then append these two cards inside the grid div, after the existing Submitted card:

```tsx
        {/* Published Results */}
        <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
          <StatCard
            icon={
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            }
            metric={publishedAttemptsCount.toString()}
            label="Published Results"
            context="Results visible to students"
            iconColor="brand"
          />
        </div>

        {/* Passing Rate */}
        <div className="animate-fade-up" style={{ animationDelay: "320ms" }}>
          <StatCard
            icon={
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
            metric={publishedPassingRate != null ? `${publishedPassingRate}%` : "—"}
            label="Passing Rate"
            context="Of all submitted attempts"
            iconColor="success"
          />
        </div>
```

- [ ] **Step 4: Add histogram cards as a new row**

After the `{/* Row 2: Exam Status + Faculty Activity + Spotlight Issues */}` closing `</div>` and before `{/* Row 3: Recent Submissions */}`, insert:

```tsx
      {/* Row 3: Histograms */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-up" style={{ animationDelay: "300ms" }}>

        {/* Pass / Fail Histogram */}
        <Card>
          <CardHeader>
            <h2 className="card-title">Pass / Fail Distribution</h2>
          </CardHeader>
          <CardBody>
            {pfTotal === 0 ? (
              <p className="text-sm text-slate-400 py-2">No results recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {([
                  { label: "Pass", count: pfPassCount, colorClass: "bg-emerald-500" },
                  { label: "Fail", count: pfFailCount, colorClass: "bg-red-400" },
                ] as const).map(({ label, count, colorClass }) => (
                  <div key={label} className="flex items-center gap-2">
                    <span className="w-8 text-xs text-slate-500 dark:text-zinc-400 shrink-0">{label}</span>
                    <AnimatedBar
                      percent={pfTotal > 0 ? (count / pfTotal) * 100 : 0}
                      colorClass={colorClass}
                      height="h-3"
                      delay={400}
                      className="flex-1"
                    />
                    <span className="w-10 text-right text-xs tabular-nums text-slate-600 dark:text-zinc-300 shrink-0">
                      {pfTotal > 0 ? Math.round((count / pfTotal) * 100) : 0}%
                    </span>
                    <span className="w-8 text-right text-xs tabular-nums text-slate-400 shrink-0">
                      ({count})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {/* Score Distribution Histogram */}
        <Card>
          <CardHeader>
            <h2 className="card-title">Score Distribution</h2>
          </CardHeader>
          <CardBody>
            {submittedAttempts.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">No results recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {scoreBands.map(({ label, count }, i) => (
                  <div key={label} className="flex items-center gap-2">
                    <span className="w-14 text-xs text-slate-500 dark:text-zinc-400 shrink-0">{label}</span>
                    <AnimatedBar
                      percent={(count / maxBandCount) * 100}
                      colorClass="bg-brand-500"
                      height="h-3"
                      delay={400 + i * 60}
                      className="flex-1"
                    />
                    <span className="w-8 text-right text-xs tabular-nums text-slate-400 shrink-0">
                      ({count})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

      </div>
```

Note: what was previously "Row 3: Recent Submissions" is now Row 4. No changes needed to that section.

- [ ] **Step 5: Verify TypeScript compiles**

```
npx tsc --noEmit 2>&1 | grep -v "\.next"
```

Expected: no errors.

- [ ] **Step 6: Run full test suite**

```
npx vitest run
```

Expected: all tests pass (admin/page.tsx has no unit tests — correctness verified in browser).

- [ ] **Step 7: Commit**

```
git add src/app/(admin)/admin/page.tsx
git commit -m "feat(admin): add Published Results + Passing Rate KPI cards and two histograms to dashboard"
```

---

## Self-Review Checklist

After all 8 tasks, verify:

- [ ] `toCsv` handles commas, quotes, newlines, empty strings — 7 tests ✓
- [ ] `exportStudents` guards zero-attempt avg (blank, not NaN) — test ✓
- [ ] `exportFaculty` deduplicates students across classes (Set) — test ✓
- [ ] `exportAttempts` uses `status = "SUBMITTED"` comment noting evolution path — ✓
- [ ] Route handler has `export const dynamic = "force-dynamic"` — ✓
- [ ] Route handler validates `type` against allowlist before calling exporter — ✓
- [ ] Route handler checks `getCurrentUser()` + `role === "ADMIN"` before any Prisma call — ✓
- [ ] Reports page anchor tags have NO `download` attribute — ✓
- [ ] Dashboard `Promise.all` has no N+1 — all counts use Prisma aggregations — ✓
- [ ] `publishedPassingRate` is `null` (not `NaN`) when `publishedPassingTotal === 0` — ✓
- [ ] Histograms render empty state when `submittedAttempts.length === 0` — ✓
