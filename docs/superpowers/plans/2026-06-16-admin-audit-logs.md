# Admin Audit Logs + Activity Feed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an `AuditLog` table, a `logAudit()` helper, retrofit 3 existing mutation routes to write audit records, and surface the last 10 entries as a "Recent Activity" feed card on the admin dashboard.

**Architecture:** Raw-string actor linkage — `actorId` and `actorEmail` are stored as plain strings (no FK), so audit records survive user deletion. `logAudit()` is fire-and-forget at each call site (`.catch()` ensures audit failures never block the caller or surface a 500 to the client). The dashboard feed is a server-rendered card queried alongside all other dashboard data in the existing `Promise.all`.

**Tech Stack:** Prisma 5 / SQLite, Next.js 14 App Router, TypeScript, vitest

---

## File Map

| File | Change |
|---|---|
| `prisma/schema.prisma` | Add `AuditLog` model |
| `src/lib/audit.ts` | Create — `logAudit()` helper + `AuditAction` constants |
| `src/lib/__tests__/audit.test.ts` | Create — 5 unit tests |
| `src/app/api/exams/[id]/publish/route.ts` | Add `RESULT_PUBLISHED` log after publish commit |
| `src/app/api/exams/[id]/questions/route.ts` | Add `QUESTIONS_SAVED` log after transaction |
| `src/app/api/admin/exports/[type]/route.ts` | Add `EXPORT_DOWNLOADED` log after export |
| `src/app/(admin)/admin/page.tsx` | Add `recentActivity` query + activity feed card |

---

## Task 1: AuditLog Prisma schema + migration

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add the AuditLog model**

Append to the bottom of `prisma/schema.prisma`, after the existing `OmrSheet` model:

```prisma
model AuditLog {
  id          String   @id @default(cuid())
  actorId     String   // User.id — raw string, no FK; records survive user deletion
  actorEmail  String   // denormalized at time of action
  actorRole   String   // "ADMIN" | "FACULTY"
  action      String   // "RESULT_PUBLISHED" | "QUESTIONS_SAVED" | "EXPORT_DOWNLOADED"
  entityType  String   // "Exam" | "Export"
  entityId    String   // primary key of the affected entity
  metadata    String?  // JSON-encoded context (SQLite has no native JSON type)
  createdAt   DateTime @default(now())

  @@index([actorId])
  @@index([entityType, entityId])
  @@index([createdAt])
}
```

- [ ] **Step 2: Run migration**

```bash
npx prisma migrate dev --name add-audit-log
```

Expected output includes:
```
Applying migration `<timestamp>_add_audit_log`
Your database is now in sync with your schema.
✔ Generated Prisma Client
```

- [ ] **Step 3: Verify no test regressions**

```bash
npx vitest run
```

Expected: all existing tests still pass (the new model has no relations that affect existing queries).

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(audit): add AuditLog model with indexes"
```

---

## Task 2: `logAudit()` helper (TDD)

**Files:**
- Create: `src/lib/audit.ts`
- Create: `src/lib/__tests__/audit.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/audit.test.ts`:

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";

// vi.mock is hoisted — must be declared before module imports
vi.mock("@/lib/db", () => ({
  prisma: { auditLog: { create: vi.fn() } },
}));

import { logAudit, AuditAction } from "@/lib/audit";
import { prisma } from "@/lib/db";

const baseEntry = {
  actorId:    "user-1",
  actorEmail: "admin@school.edu",
  actorRole:  "ADMIN",
  action:     AuditAction.RESULT_PUBLISHED,
  entityType: "Exam",
  entityId:   "exam-abc",
};

beforeEach(() => {
  vi.mocked(prisma.auditLog.create).mockResolvedValue({} as never);
});

describe("logAudit()", () => {
  it("calls prisma.auditLog.create with the correct field shape", async () => {
    await logAudit(baseEntry);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorId:    "user-1",
        actorEmail: "admin@school.edu",
        actorRole:  "ADMIN",
        action:     "RESULT_PUBLISHED",
        entityType: "Exam",
        entityId:   "exam-abc",
        metadata:   null,
      },
    });
  });

  it("JSON-encodes metadata when provided", async () => {
    await logAudit({ ...baseEntry, metadata: { examTitle: "Midterm", studentCount: 30 } });
    const [call] = vi.mocked(prisma.auditLog.create).mock.calls;
    expect(call[0].data.metadata).toBe('{"examTitle":"Midterm","studentCount":30}');
  });

  it("passes null for metadata when omitted", async () => {
    await logAudit(baseEntry);
    const [call] = vi.mocked(prisma.auditLog.create).mock.calls;
    expect(call[0].data.metadata).toBeNull();
  });

  it("resolves to undefined on success", async () => {
    await expect(logAudit(baseEntry)).resolves.toBeUndefined();
  });

  it("rejects when prisma.auditLog.create throws (caller must .catch())", async () => {
    vi.mocked(prisma.auditLog.create).mockRejectedValueOnce(new Error("DB error"));
    await expect(logAudit(baseEntry)).rejects.toThrow("DB error");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run src/lib/__tests__/audit.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/audit'`

- [ ] **Step 3: Create `src/lib/audit.ts`**

```ts
import { prisma } from "@/lib/db";

export const AuditAction = {
  RESULT_PUBLISHED:  "RESULT_PUBLISHED",
  QUESTIONS_SAVED:   "QUESTIONS_SAVED",
  EXPORT_DOWNLOADED: "EXPORT_DOWNLOADED",
} as const;

export interface AuditEntry {
  actorId:    string;
  actorEmail: string;
  actorRole:  string;
  action:     string;
  entityType: string;
  entityId:   string;
  metadata?:  Record<string, unknown>;
}

export async function logAudit(entry: AuditEntry): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorId:    entry.actorId,
      actorEmail: entry.actorEmail,
      actorRole:  entry.actorRole,
      action:     entry.action,
      entityType: entry.entityType,
      entityId:   entry.entityId,
      metadata:   entry.metadata ? JSON.stringify(entry.metadata) : null,
    },
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run src/lib/__tests__/audit.test.ts
```

Expected: PASS (5/5)

- [ ] **Step 5: Commit**

```bash
git add src/lib/audit.ts src/lib/__tests__/audit.test.ts
git commit -m "feat(audit): add logAudit() helper with unit tests"
```

---

## Task 3: Retrofit publish route — `RESULT_PUBLISHED`

**Files:**
- Modify: `src/app/api/exams/[id]/publish/route.ts`

- [ ] **Step 1: Add import**

At the top of the file, after the existing imports, add:

```ts
import { logAudit, AuditAction } from "@/lib/audit";
```

- [ ] **Step 2: Add the log call**

After the `if (count === 0)` early-return block (line 65–79), insert the log call. This fires as soon as the DB confirms the publish happened, regardless of notification outcome:

```ts
  // Exam was just published — write audit record (non-blocking)
  logAudit({
    actorId:    auth.user.id,
    actorEmail: auth.user.email,
    actorRole:  auth.user.role,
    action:     AuditAction.RESULT_PUBLISHED,
    entityType: "Exam",
    entityId:   params.id,
    metadata:   { examTitle: exam.title },
  }).catch((err) => console.error("[audit] RESULT_PUBLISHED log failed:", err));
```

The full `POST` function after modification looks like:

```ts
export async function POST(
  _req: NextRequest,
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

  const now = new Date();
  const snapshot = await snapshotSubmittedAttempts(params.id);
  const count = await setExamPublishedState(params.id, auth.user.facultyId, now);

  if (count === 0) {
    const existing = await prisma.exam.findUnique({
      where: { id: params.id },
      select: { resultsPublishedAt: true },
    });
    return NextResponse.json({
      ok: true,
      status: "already_published",
      publishedAt: existing?.resultsPublishedAt ?? null,
      studentCount: 0,
    });
  }

  // Exam was just published — write audit record (non-blocking)
  logAudit({
    actorId:    auth.user.id,
    actorEmail: auth.user.email,
    actorRole:  auth.user.role,
    action:     AuditAction.RESULT_PUBLISHED,
    entityType: "Exam",
    entityId:   params.id,
    metadata:   { examTitle: exam.title },
  }).catch((err) => console.error("[audit] RESULT_PUBLISHED log failed:", err));

  if (snapshot.length === 0) {
    return NextResponse.json({
      ok: true,
      status: "no_submissions",
      publishedAt: now,
      studentCount: 0,
    });
  }

  let studentCount = 0;
  try {
    studentCount = await sendPublishNotifications(snapshot, params.id, exam.title);
  } catch (err) {
    console.error("[publish] notification fanout failed:", err);
  }

  return NextResponse.json({
    ok: true,
    status: "published",
    publishedAt: now,
    studentCount,
  });
}
```

- [ ] **Step 3: Verify type-check passes**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep "publish"
```

Expected: no output (no new errors in this file).

- [ ] **Step 4: Commit**

```bash
git add src/app/api/exams/[id]/publish/route.ts
git commit -m "feat(audit): log RESULT_PUBLISHED on exam publish"
```

---

## Task 4: Retrofit questions route — `QUESTIONS_SAVED`

**Files:**
- Modify: `src/app/api/exams/[id]/questions/route.ts`

- [ ] **Step 1: Add import**

At the top of the file, after the existing imports:

```ts
import { logAudit, AuditAction } from "@/lib/audit";
```

- [ ] **Step 2: Add the log call**

After the `try { ... } catch (err) { ... return jsonError(...) }` block and before `return NextResponse.json(...)`, insert:

```ts
  logAudit({
    actorId:    auth.user.id,
    actorEmail: auth.user.email,
    actorRole:  auth.user.role,
    action:     AuditAction.QUESTIONS_SAVED,
    entityType: "Exam",
    entityId:   params.id,
    metadata:   { count: parsed.data.questions.length, examTitle: exam.title },
  }).catch((err) => console.error("[audit] QUESTIONS_SAVED log failed:", err));

  return NextResponse.json({ ok: true, count: parsed.data.questions.length });
```

The full `POST` function after modification — only the end changes, everything else stays identical:

```ts
  try {
    await prisma.$transaction([
      prisma.question.deleteMany({ where: { examId: exam.id } }),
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
    ]);
  } catch (err) {
    console.error("[questions POST] transaction failed:", err);
    return jsonError("Database error while saving questions.", 500);
  }

  logAudit({
    actorId:    auth.user.id,
    actorEmail: auth.user.email,
    actorRole:  auth.user.role,
    action:     AuditAction.QUESTIONS_SAVED,
    entityType: "Exam",
    entityId:   params.id,
    metadata:   { count: parsed.data.questions.length, examTitle: exam.title },
  }).catch((err) => console.error("[audit] QUESTIONS_SAVED log failed:", err));

  return NextResponse.json({ ok: true, count: parsed.data.questions.length });
}
```

- [ ] **Step 3: Verify type-check passes**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep "questions/route"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/exams/[id]/questions/route.ts
git commit -m "feat(audit): log QUESTIONS_SAVED on bulk question save"
```

---

## Task 5: Retrofit exports route — `EXPORT_DOWNLOADED`

**Files:**
- Modify: `src/app/api/admin/exports/[type]/route.ts`

- [ ] **Step 1: Add import**

At the top of the file, after the existing imports:

```ts
import { logAudit, AuditAction } from "@/lib/audit";
```

- [ ] **Step 2: Add the log call**

After `const { csv, filename } = await exporters[type]();` and before the `return new Response(...)`:

```ts
  logAudit({
    actorId:    user.id,
    actorEmail: user.email,
    actorRole:  user.role,
    action:     AuditAction.EXPORT_DOWNLOADED,
    entityType: "Export",
    entityId:   type,
    metadata:   { filename },
  }).catch((err) => console.error("[audit] EXPORT_DOWNLOADED log failed:", err));

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
```

Full `GET` function after modification:

```ts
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

  const exporters: Record<ExportType, () => Promise<{ csv: string; filename: string }>> = {
    students: () => exportStudents(prisma),
    faculty:  () => exportFaculty(prisma),
    exams:    () => exportExams(prisma),
    attempts: () => exportAttempts(prisma),
  };

  const { csv, filename } = await exporters[type]();

  logAudit({
    actorId:    user.id,
    actorEmail: user.email,
    actorRole:  user.role,
    action:     AuditAction.EXPORT_DOWNLOADED,
    entityType: "Export",
    entityId:   type,
    metadata:   { filename },
  }).catch((err) => console.error("[audit] EXPORT_DOWNLOADED log failed:", err));

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
```

- [ ] **Step 3: Verify type-check passes**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | grep "exports"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/admin/exports/[type]/route.ts
git commit -m "feat(audit): log EXPORT_DOWNLOADED on CSV export"
```

---

## Task 6: Admin dashboard activity feed

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

**Context:** The admin dashboard is at `src/app/(admin)/admin/page.tsx`. It already has an `await Promise.all([...])` with 15 queries destructured into named variables. The `relativeTime()` helper is already defined in this file. The page accepts `searchParams: { ay?: string }` and the year-filter logic uses `atyw`, `exyw`, `clyw` filter objects. Audit logs are **not** filtered by academic year — they are system-wide events.

- [ ] **Step 1: Add `recentActivity` to the destructuring list**

In the destructuring block (the `const [ ... ] = await Promise.all([...])` section), add `recentActivity` as the 16th item:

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
    examGroups,
    allClasses,
    examsWithNoQuestions,
    classesWithNoExams,
    recentSubmissions,
    yearlyData,
    recentActivity,       // ← add this
  ] = await Promise.all([
```

- [ ] **Step 2: Add the `recentActivity` query as the 16th item in Promise.all**

Append after the `yearlyData` query (the last item in Promise.all), just before the closing `]);`:

```ts
    // Recent admin/faculty activity — system-wide, not filtered by academic year
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id:         true,
        actorEmail: true,
        actorRole:  true,
        action:     true,
        entityType: true,
        entityId:   true,
        metadata:   true,
        createdAt:  true,
      },
    }),
```

- [ ] **Step 3: Add helper functions and the ACTION_LABEL map**

In the `// ── Derived values ───` section, before the `const firstName = ...` line, add:

```ts
  // Activity feed helpers
  const ACTION_LABEL: Record<string, string> = {
    RESULT_PUBLISHED:  "published results",
    QUESTIONS_SAVED:   "saved questions",
    EXPORT_DOWNLOADED: "downloaded",
  };

  function parseMeta(raw: string | null): Record<string, unknown> {
    if (!raw) return {};
    try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; }
  }

  function activityTarget(log: {
    action: string; entityType: string; entityId: string; metadata: string | null;
  }): string {
    const meta = parseMeta(log.metadata);
    if ((log.action === "RESULT_PUBLISHED" || log.action === "QUESTIONS_SAVED") && meta.examTitle) {
      return `"${meta.examTitle as string}"`;
    }
    if (log.action === "EXPORT_DOWNLOADED") return `${log.entityId} CSV`;
    return `${log.entityType} ${log.entityId.slice(0, 8)}`;
  }
```

- [ ] **Step 4: Add the Recent Activity card to the JSX**

After the `{/* Recent Submissions */}` section and before `{/* Faculty Activity + Exam Status + Spotlight Issues */}`, insert:

```tsx
      {/* Recent Activity */}
      <div className="animate-fade-up" style={{ animationDelay: "320ms" }}>
        <Card>
          <CardHeader><h2 className="card-title">Recent Activity</h2></CardHeader>
          <CardBody className="p-0">
            {recentActivity.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>}
                  title="No activity yet"
                  message="System actions appear here once faculty and admins interact with the platform."
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {recentActivity.map((log) => (
                  <li key={log.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 mt-0.5 select-none">
                      <span className="text-[9px] font-bold text-slate-500 dark:text-zinc-400">
                        {log.actorRole === "ADMIN" ? "AD" : "FC"}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-slate-700 dark:text-zinc-200">
                        <span className="font-medium">{log.actorEmail.split("@")[0]}</span>
                        {" "}{ACTION_LABEL[log.action] ?? log.action.toLowerCase().replace(/_/g, " ")}
                        {" "}<span className="text-slate-500 dark:text-zinc-400">{activityTarget(log)}</span>
                      </p>
                      <p className="caption-text mt-0.5">{log.createdAt ? relativeTime(log.createdAt) : "—"}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
```

- [ ] **Step 5: Verify TypeScript**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1
```

Expected: only the pre-existing `OmrUploadModal.tsx` error — no new errors.

- [ ] **Step 6: Run full test suite**

```bash
npx vitest run
```

Expected: all tests pass (the new query is additive; no existing query was changed).

- [ ] **Step 7: Commit**

```bash
git add src/app/(admin)/admin/page.tsx
git commit -m "feat(audit): add Recent Activity feed to admin dashboard"
```

---

## Self-Review Checklist

**Spec coverage:**
- ✅ AuditLog model with raw-string actor fields — Task 1
- ✅ `logAudit()` helper with action constants — Task 2
- ✅ `RESULT_PUBLISHED` event on exam publish — Task 3
- ✅ `QUESTIONS_SAVED` event on question bulk-save — Task 4
- ✅ `EXPORT_DOWNLOADED` event on CSV export — Task 5
- ✅ Admin dashboard activity feed card (last 10) — Task 6
- ✅ Audit failures never block callers — `.catch()` on all call sites
- ✅ Records survive user deletion — no FK, raw strings

**Notes for future tasks:**
- The activity feed is intentionally NOT filtered by the academic year switcher — audit logs are system-wide events. AY-scoped activity filtering belongs in Phase 2.3 (advanced filter engine).
- `EXAM_CREATED` and `EXAM_DELETED` events are not covered here — add them when the exam management routes are refactored in Phase 2.3.
