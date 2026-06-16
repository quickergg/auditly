# Phase 3.1 — Report Engine Design

**Date:** 2026-06-16
**Status:** Approved

---

## Goal

Build a dual-output report engine that produces PDF and Excel reports from a single shared data layer. Three report types in scope: Exam Report, Class Report, Student Report. The engine is the foundation for Phase 3.2 (Scheduled Reports) and Phase 3.3 (Trend Intelligence).

---

## Architecture

```
buildExamReport()  ──┐
buildClassReport() ──┤──► { meta, raw, analytics } ──┬──► renderPdfExam()
buildStudentReport()─┘                                ├──► renderExcelExam()
                                                      └──► (Phase 3.2 email digest)
```

One builder per report type produces a typed `ReportData` object. Two renderers per type consume it. Neither renderer knows how data was fetched. Neither builder knows about PDF or Excel.

---

## File Map

```
src/lib/admin/reports/
  types.ts                          ← all TypeScript interfaces
  registry.ts                       ← REPORT_REGISTRY (builder + renderer lookup)
  builders/
    buildExamReport.ts
    buildClassReport.ts
    buildStudentReport.ts
  analytics/
    computeExamAnalytics.ts         ← pure fn, reusable by Phase 3.3
    computeClassAnalytics.ts
    computeStudentAnalytics.ts
  renderers/
    pdf/
      renderPdfExam.ts
      renderPdfClass.ts
      renderPdfStudent.ts
      documents/
        ExamReportDocument.tsx      ← @react-pdf/renderer JSX
        ClassReportDocument.tsx
        StudentReportDocument.tsx
    excel/
      renderExcelExam.ts
      renderExcelClass.ts
      renderExcelStudent.ts

src/app/api/admin/reports/[type]/generate/
  route.ts                          ← GET handler
```

Existing Phase 2 CSV exports in `src/lib/admin/exports/` are unchanged.

---

## Report Data Schema

### Shared types

```ts
// src/lib/admin/reports/types.ts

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
```

### Raw layer (DB-shaped, no derivations)

```ts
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
    correctCount: number;   // derived at fetch time: answers.filter(a => a.isCorrect).length
    totalAnswers: number;   // derived at fetch time: answers.length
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
  attempts: {
    studentId: string;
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
```

### Analytics layer (pure functions of raw, no Prisma)

```ts
export interface ExamAnalytics {
  stats: {
    attemptCount: number;
    passCount: number;
    failCount: number;
    avgPercent: number | null;
    passRate: number | null;  // 0–100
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
  // Linear slope over chronological percent sequence.
  // "insufficient_data" when fewer than 3 submitted attempts exist.
  trend: "improving" | "stable" | "declining" | "insufficient_data";
}
```

### Combined report types

```ts
export interface ExamReportData    { meta: ReportMeta; raw: ExamRaw;    analytics: ExamAnalytics }
export interface ClassReportData   { meta: ReportMeta; raw: ClassRaw;   analytics: ClassAnalytics }
export interface StudentReportData { meta: ReportMeta; raw: StudentRaw; analytics: StudentAnalytics }

export type ReportData = ExamReportData | ClassReportData | StudentReportData;
export type ReportType = "exam" | "class" | "student";
export type OutputFormat = "pdf" | "excel";
```

---

## Aggregation Layer — Query Boundaries

Each builder runs a fixed, small set of Prisma queries in parallel where possible. No single-deep-include idealism; no N+1 loops.

### `buildExamReport(examId, meta, prisma)` — 3 queries

```ts
// Q1: exam + class + faculty + academic year meta
const exam = await prisma.exam.findUniqueOrThrow({
  where: { id: examId },
  include: {
    class: { include: { faculty: true, academicYear: true } },
  },
});

// Q2: submitted attempts + student identity
const attempts = await prisma.examAttempt.findMany({
  where: { examId, status: "SUBMITTED" },
  include: {
    student: {
      select: { studentNumber: true, firstName: true, lastName: true, yearLevel: true },
    },
  },
  orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
});

// Q3: questions with answer correctness counts
const questions = await prisma.question.findMany({
  where: { examId },
  select: {
    number: true,
    topic: true,
    aiDifficulty: true,
    attemptAnswers: {
      where: { attempt: { status: "SUBMITTED" } },
      select: { isCorrect: true },
    },
  },
  orderBy: { number: "asc" },
});
// Normalize: correctCount = q.attemptAnswers.filter(a => a.isCorrect).length
```

### `buildClassReport(classId, meta, prisma)` — 3 queries

```ts
// Q1: class + faculty + academicYear meta
const cls = await prisma.class.findUniqueOrThrow({
  where: { id: classId },
  include: { faculty: true, academicYear: true },
});

// Q2: enrolled students (ordered for roster display)
const enrollments = await prisma.classEnrollment.findMany({
  where: { classId },
  include: {
    student: {
      select: { studentNumber: true, firstName: true, lastName: true, yearLevel: true },
    },
  },
  orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
});

// Q3: all submitted attempts for all exams in this class
//     (bounded by class size × exam count — typically < 1 000 rows)
const attempts = await prisma.examAttempt.findMany({
  where: { exam: { classId }, status: "SUBMITTED" },
  select: {
    studentId: true,
    examId: true,
    percent: true,
    passed: true,
    exam: { select: { id: true, title: true, passingPercent: true } },
  },
});
// Exams list is derived from unique exam values in the attempts, so no separate exam query needed.
```

### `buildStudentReport(studentId, meta, prisma)` — 2 queries

```ts
// Q1: studentProfile + user.email
const student = await prisma.studentProfile.findUniqueOrThrow({
  where: { id: studentId },
  include: { user: { select: { email: true } } },
});

// Q2: submitted attempts, chronological, with exam + class name
const attempts = await prisma.examAttempt.findMany({
  where: { studentId, status: "SUBMITTED" },
  select: {
    percent: true,
    passed: true,
    enteredAt: true,
    exam: {
      select: {
        title: true,
        passingPercent: true,
        class: { select: { name: true } },
      },
    },
  },
  orderBy: { enteredAt: "asc" }, // chronological order required for trend computation
});
```

### Builder contract

```ts
export async function buildExamReport(
  examId: string,
  meta: Omit<ReportMeta, "generatedAt">,
  prisma: PrismaClient
): Promise<ExamReportData> {
  const [examRow, attemptRows, questionRows] = await Promise.all([q1, q2, q3]);
  const raw       = normalizeExamRaw(examRow, attemptRows, questionRows);
  const analytics = computeExamAnalytics(raw);
  return { meta: { ...meta, generatedAt: new Date() }, raw, analytics };
}
```

`normalizeExam/Class/StudentRaw()` and `computeExam/Class/StudentAnalytics()` are exported pure functions. Phase 3.3 (Trend Intelligence) calls the compute functions directly — no re-querying.

---

## Analytics Computation

### `computeExamAnalytics(raw: ExamRaw): ExamAnalytics`

- `passCount` / `failCount` counted from `raw.attempts[].passed`
- `avgPercent` = mean of non-null `percent` values; null if zero attempts
- `passRate` = `(passCount / attemptCount) * 100`; null if zero attempts
- `insightBadge` per attempt: calls existing `buildInsightBadge(percent, passingPercent)` from `src/lib/assessment-list.ts`
- `difficultyIndex` per question: `correctCount / totalAnswers`; `0` if `totalAnswers === 0`

### `computeStudentAnalytics(raw: StudentRaw): StudentAnalytics`

- `trend` uses a simple linear regression slope over the chronological `percent` sequence:
  - slope > +2 per exam → `"improving"`
  - slope < -2 per exam → `"declining"`
  - otherwise → `"stable"`
  - fewer than 3 attempts → `"insufficient_data"`
- The `+2 / -2` threshold is a named constant (`TREND_SLOPE_THRESHOLD = 2`) for easy tuning.

### `computeClassAnalytics(raw: ClassRaw): ClassAnalytics`

- `overallPassRate` = total passed attempts / total submitted attempts across all exams
- `perExam[].passRate` = per-exam equivalent
- `perStudent[].avgPercent` = student's mean percent across all exams in the class

---

## Registry and Route Handler

### `registry.ts`

```ts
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
```

### Route handler — `GET /api/admin/reports/[type]/generate?format=pdf|excel&id=<id>`

```ts
// src/app/api/admin/reports/[type]/generate/route.ts

const VALID_TYPES  = ["exam", "class", "student"] as const;
const VALID_FORMATS = ["pdf", "excel"] as const;

export async function GET(req: NextRequest, { params }: { params: { type: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return new Response("Unauthorized", { status: 401 });

  if (!VALID_TYPES.includes(params.type as ReportType))
    return new Response(`Unknown report type: ${params.type}`, { status: 400 });

  const format = req.nextUrl.searchParams.get("format") as OutputFormat | null;
  if (!format || !VALID_FORMATS.includes(format))
    return new Response("format must be pdf or excel", { status: 400 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return new Response("id is required", { status: 400 });

  const ay = req.nextUrl.searchParams.get("ay") ?? null;
  const meta = { generatedBy: user.email, academicYear: ay };

  const type  = params.type as ReportType;
  const entry = REPORT_REGISTRY[type];
  const data  = await entry.build(id, meta, prisma);
  const result = await entry[format](data);

  logAudit({
    actorId: user.id, actorEmail: user.email, actorRole: user.role,
    action: AuditAction.REPORT_GENERATED,
    entityType: "Report",
    entityId: `${type}/${id}`,
    metadata: { format, reportType: type, academicYear: ay },
  }).catch((err) => console.error("[audit] REPORT_GENERATED log failed:", err));

  return new Response(result.buffer, {
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
    },
  });
}
```

`AuditAction.REPORT_GENERATED` is a new constant added to `src/lib/audit.ts` alongside the existing three.

---

## Output Renderers

### PDF — `@react-pdf/renderer`

Each PDF renderer is a thin wrapper:

```ts
// src/lib/admin/reports/renderers/pdf/renderPdfExam.ts
import { renderToBuffer } from "@react-pdf/renderer";
import { ExamReportDocument } from "./documents/ExamReportDocument";

export async function renderPdfExam(data: ExamReportData): Promise<BufferResult> {
  const buffer = Buffer.from(await renderToBuffer(<ExamReportDocument data={data} />));
  const date   = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename: `exam-report-${date}.pdf`,
  };
}
```

`ExamReportDocument.tsx` is a React component using `@react-pdf/renderer` primitives (`Document`, `Page`, `View`, `Text`, `StyleSheet`). It does not import Prisma or any server utilities.

**PDF section layout per report type:**

| Report | Sections |
|---|---|
| `exam` | Header (exam title, class, faculty) · Summary stats (pass rate, avg %) · Student Results table · Item Analysis table |
| `class` | Header (class, faculty, AY) · Class stats · Exam list with pass rates · Student roster with per-exam scores |
| `student` | Header (student info) · Performance summary · Exam history table (chronological) |

### Excel — `exceljs`

```ts
// src/lib/admin/reports/renderers/excel/renderExcelExam.ts
import ExcelJS from "exceljs";

export async function renderExcelExam(data: ExamReportData): Promise<BufferResult> {
  const wb = new ExcelJS.Workbook();
  buildSummarySheet(wb, data);
  buildStudentResultsSheet(wb, data);
  buildItemAnalysisSheet(wb, data);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const date   = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename: `exam-report-${date}.xlsx`,
  };
}
```

**Excel sheet layout per report type:**

| Report | Sheets |
|---|---|
| `exam` | Summary · Student Results · Item Analysis |
| `class` | Summary · Student Roster · Exam Results · Performance Matrix |
| `student` | Profile · Exam History |

PDF sections and Excel sheets are structurally equivalent — same data, same ordering. Adding a field to `ExamRaw` surfaces in both output formats.

---

## Security Constraints

- Route requires `user.role === "ADMIN"` — faculty cannot generate institution-wide reports
- `type` validated against `VALID_TYPES` allowlist — unknown types → 400
- `format` validated against `VALID_FORMATS` allowlist — unknown formats → 400
- `id` is required — missing id → 400
- `correctChoice` is **never** included in any report data or output (not fetched in Q3)
- `passwordHash` is **never** fetched or exposed in any report
- Every successful generation is written to `AuditLog` with `REPORT_GENERATED`

---

## UI Surface

The API route is the only new server surface. Download buttons are added at three existing locations — no new pages needed:

| Download trigger | Location | Report type |
|---|---|---|
| "Download Report (PDF/Excel)" | Faculty exam results page — `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` | `exam` |
| "Download Class Report" | Admin class detail or faculty classes page | `class` |
| "Download Student Report" | Admin user detail page | `student` |

Button pattern: a small split-button or two `<a>` links that call the generate route with `?format=pdf` and `?format=excel`. The buttons are admin-only (or faculty for their own exam). UI implementation details are left to the plan.

`AuditAction.REPORT_GENERATED = "REPORT_GENERATED"` is added to the `AuditAction` const in `src/lib/audit.ts` alongside the existing three constants. The `AuditEntry.action` union type expands automatically because it is `typeof AuditAction[keyof typeof AuditAction]`.

---

## Dependencies

New packages required (not yet installed):

| Package | Purpose |
|---|---|
| `@react-pdf/renderer` | Server-side PDF generation via React JSX |
| `exceljs` | Multi-sheet Excel workbook generation |

No other new dependencies. The engine reuses:
- `src/lib/db.ts` (prisma client)
- `src/lib/assessment-list.ts` (`buildInsightBadge`)
- `src/lib/audit.ts` (`logAudit`, `AuditAction`)
- `src/lib/session.ts` (`getCurrentUser`)

---

## Testing Strategy

- **Unit tests for each compute function** (`computeExamAnalytics`, `computeClassAnalytics`, `computeStudentAnalytics`) — pure functions, no mocking needed, test with fixture data
- **Unit tests for normalize functions** (`normalizeExamRaw`, etc.) — verify field mapping from Prisma shape to raw schema
- **Integration tests for builders** — mock Prisma, assert correct query call structure and that raw + analytics fields are populated
- **No rendering tests** — PDF/Excel output is visual; correctness verified by manual inspection of generated files

Test files:
```
src/lib/admin/reports/__tests__/
  computeExamAnalytics.test.ts
  computeClassAnalytics.test.ts
  computeStudentAnalytics.test.ts
  buildExamReport.test.ts
  buildClassReport.test.ts
  buildStudentReport.test.ts
```
