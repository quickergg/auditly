# Slice 6: Dashboard Modernization — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite both the Admin and Faculty dashboard pages from basic navigation landing pages into data-rich operational dashboards using server-side Prisma queries and no new API routes.

**Architecture:** Both dashboards are pure async server components — all data is fetched inline in `page.tsx` via `Promise.all`. No client components, no new API routes, no third-party chart libraries. CSS bars (same pattern as the existing results page) are used for exam status distribution.

**Tech Stack:** Next.js 14 App Router (server components), Prisma 5.18 SQLite, TypeScript 5, Tailwind CSS 3, existing UI primitives (`Card`, `CardBody`, `CardHeader`, `Badge`).

---

## File Map

| File | Change |
|---|---|
| `src/app/(admin)/admin/page.tsx` | Full rewrite — 3-row dashboard |
| `src/app/(faculty)/faculty/page.tsx` | Full rewrite — 3-row dashboard |

No new files. No new API routes. No schema changes.

---

## Context the implementer needs

### Project structure
- `src/lib/db.ts` — exports `prisma` (PrismaClient singleton)
- `src/lib/session.ts` — exports `getCurrentUser()` returning `CurrentUser | null`
  - `CurrentUser.facultyId` = `FacultyProfile.id` (not `User.id`)
  - `CurrentUser.role` is `"ADMIN" | "FACULTY" | "STUDENT"`
- `src/components/ui/Card.tsx` — exports `Card`, `CardHeader`, `CardBody` (all accept `className` via `clsx`)
- `src/components/ui/Badge.tsx` — exports `Badge` with variants: `default`, `success`, `warning`, `danger`, `info`, `purple`, `draft`, `published`, `closed`

### Prisma schema (key models)
```
User          { id, email, role }
FacultyProfile { id, userId, firstName, lastName, employeeId, classes[] }
Class          { id, facultyId, name, code, exams[], enrollments[], _count }
Exam           { id, classId, title, status (DRAFT|PUBLISHED|CLOSED), questions[], attempts[] }
Question       { id, examId, topic (String?), correctChoice }   ← never select correctChoice
ExamAttempt    { id, examId, studentId, percent, passed, status (IN_PROGRESS|SUBMITTED), enteredAt }
AttemptAnswer  { id, attemptId, questionId, isCorrect }         ← use isCorrect, not correctChoice
```

### CSS bar pattern (from `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`)
```tsx
<div className="flex items-center gap-2">
  <span className="w-16 text-right text-xs text-slate-500">{label}</span>
  <div className="flex-1 bg-slate-100 rounded-sm h-2.5 overflow-hidden">
    <div
      className={`h-full rounded-sm ${color}`}
      style={{ width: `${(count / maxCount) * 100}%` }}
    />
  </div>
  <span className="w-6 text-xs tabular-nums text-slate-600">{count}</span>
</div>
```

### Security rules (must never be violated)
- **Never select `correctChoice`** from `Question` in any query
- **Never select `passwordHash`** from `User`
- All data fetched server-side — no client components needed

---

## Task 1: Admin Dashboard

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

- [ ] **Step 1: Read the current file**

Run:
```
Get-Content "src/app/(admin)/admin/page.tsx"
```
Note the current imports — you will keep `redirect`, `prisma`, `getCurrentUser`, `Card`/`CardBody`/`CardHeader`, `Badge`. Remove `Link` (no longer needed for the Quick Links card).

- [ ] **Step 2: Write the new admin dashboard**

Replace the entire contents of `src/app/(admin)/admin/page.tsx` with:

```tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default async function AdminDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [
    facultyCount,
    studentCount,
    classCount,
    examCount,
    pendingCount,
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
    prisma.examAttempt.count({ where: { status: "IN_PROGRESS" } }),
    prisma.academicYear.findFirst({ where: { isActive: true } }),
    prisma.exam.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.class.findMany({
      include: { faculty: true, _count: { select: { exams: true } } },
    }),
    prisma.exam.count({ where: { questions: { none: {} } } }),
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

  // Faculty activity: aggregate exam count per faculty member across all their classes
  const facultyActivityMap = new Map<string, { name: string; exams: number }>();
  for (const cls of allClasses) {
    const fac = cls.faculty;
    const entry = facultyActivityMap.get(fac.id) ?? { name: fac.lastName, exams: 0 };
    entry.exams += cls._count.exams;
    facultyActivityMap.set(fac.id, entry);
  }
  const facultyActivity = Array.from(facultyActivityMap.values()).sort(
    (a, b) => b.exams - a.exams
  );

  // Exam status distribution
  const statusMap = Object.fromEntries(
    examGroups.map((g) => [g.status, g._count._all])
  );
  const draftCount = statusMap["DRAFT"] ?? 0;
  const publishedCount = statusMap["PUBLISHED"] ?? 0;
  const closedCount = statusMap["CLOSED"] ?? 0;
  const maxStatusCount = Math.max(draftCount, publishedCount, closedCount, 1);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Admin Dashboard</h1>
        {activeYear && (
          <p className="body-text">Active year: {activeYear.label}</p>
        )}
      </div>

      {/* Row 1: 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Faculty</div>
            <div className="text-2xl font-bold">{facultyCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Students</div>
            <div className="text-2xl font-bold">{studentCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Classes</div>
            <div className="text-2xl font-bold">{classCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Exams</div>
            <div className="text-2xl font-bold">{examCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Pending Scoring</div>
            <div
              className={`text-2xl font-bold ${
                pendingCount > 0 ? "text-amber-600" : ""
              }`}
            >
              {pendingCount}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Row 2: Exam Status Distribution + Faculty Activity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Exam Status</h2>
          </CardHeader>
          <CardBody className="space-y-3">
            {(
              [
                { label: "Draft",     count: draftCount,     color: "bg-slate-400" },
                { label: "Published", count: publishedCount, color: "bg-indigo-500" },
                { label: "Closed",    count: closedCount,    color: "bg-green-500"  },
              ] as const
            ).map(({ label, count, color }) => (
              <div key={label} className="flex items-center gap-2">
                <span className="w-16 text-right text-xs text-slate-500">{label}</span>
                <div className="flex-1 bg-slate-100 rounded-sm h-2.5 overflow-hidden">
                  <div
                    className={`h-full rounded-sm ${color}`}
                    style={{ width: `${(count / maxStatusCount) * 100}%` }}
                  />
                </div>
                <span className="w-6 text-xs tabular-nums text-slate-600">{count}</span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Faculty Activity</h2>
          </CardHeader>
          <CardBody>
            {facultyActivity.length === 0 ? (
              <p className="text-sm text-slate-400">No faculty yet.</p>
            ) : (
              <div className="space-y-2">
                {facultyActivity.map((f) => (
                  <div
                    key={f.name}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-slate-700">{f.name}</span>
                    <span className="text-slate-400 tabular-nums">
                      {f.exams} exam{f.exams !== 1 ? "s" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Row 3: Spotlight Issues + Recent Submissions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Spotlight Issues</h2>
          </CardHeader>
          <CardBody>
            {examsWithNoQuestions === 0 && classesWithNoExams === 0 ? (
              <p className="text-sm text-slate-400">No issues found.</p>
            ) : (
              <div className="space-y-2">
                {examsWithNoQuestions > 0 && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">Exams with no questions</span>
                    <Badge variant="danger">{examsWithNoQuestions}</Badge>
                  </div>
                )}
                {classesWithNoExams > 0 && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">Classes with no exams</span>
                    <Badge variant="warning">{classesWithNoExams}</Badge>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Recent Submissions</h2>
          </CardHeader>
          <CardBody>
            {recentSubmissions.length === 0 ? (
              <p className="text-sm text-slate-400">No submissions yet.</p>
            ) : (
              <div className="space-y-2">
                {recentSubmissions.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {a.student.lastName}, {a.student.firstName}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {a.exam.class.code} · {a.exam.title}
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <p className="text-xs font-medium tabular-nums">
                        {a.percent != null ? `${Math.round(a.percent)}%` : "—"}
                      </p>
                      <p className="text-xs text-slate-400">
                        {a.enteredAt ? relativeTime(a.enteredAt) : "—"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Run TypeScript check**

Run:
```bash
npx tsc --noEmit
```
Expected: no errors. If you see "Property '_all' does not exist" on `g._count`, change `_count: { _all: true }` to `_count: { id: true }` in the `groupBy` call and change `g._count._all` to `g._count.id` in the `statusMap` line.

- [ ] **Step 4: Commit**

```bash
git add src/app/(admin)/admin/page.tsx
git commit -m "feat: admin dashboard — 5-stat grid, exam status bars, faculty activity, spotlight issues, recent submissions"
```

---

## Task 2: Faculty Dashboard

**Files:**
- Modify: `src/app/(faculty)/faculty/page.tsx`

- [ ] **Step 1: Read the current file**

Run:
```
Get-Content "src/app/(faculty)/faculty/page.tsx"
```
Note: The current file uses `Link` (which you will remove), `Badge` (keep), `prisma` (keep), `getCurrentUser` (keep). The current file does NOT import `Card`/`CardHeader`/`CardBody` — you will add those.

- [ ] **Step 2: Write the new faculty dashboard**

Replace the entire contents of `src/app/(faculty)/faculty/page.tsx` with:

```tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function topicVariant(pct: number): "danger" | "warning" | "success" {
  if (pct < 60) return "danger";
  if (pct < 75) return "warning";
  return "success";
}

export default async function FacultyDashboard() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const facultyId = user.facultyId;

  const [
    classCount,
    examCount,
    pendingCount,
    submittedAttempts,
    needsAttentionExams,
    rawAnswers,
    recentSubmissions,
  ] = await Promise.all([
    prisma.class.count({ where: { facultyId } }),
    prisma.exam.count({ where: { class: { facultyId } } }),
    prisma.examAttempt.count({
      where: { status: "IN_PROGRESS", exam: { class: { facultyId } } },
    }),
    // Avg score + pass rate source data
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", exam: { class: { facultyId } } },
      select: { percent: true, passed: true },
    }),
    // Needs attention: drafts OR exams with 0 questions (across all statuses)
    prisma.exam.findMany({
      where: {
        class: { facultyId },
        OR: [{ status: "DRAFT" }, { questions: { none: {} } }],
      },
      select: {
        id: true,
        title: true,
        status: true,
        class: { select: { code: true } },
        _count: { select: { questions: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Topic weakness: AttemptAnswers for submitted attempts, scoped to this faculty.
    // NOTE: question.correctChoice is NOT selected — only isCorrect is used.
    prisma.attemptAnswer.findMany({
      where: {
        attempt: {
          status: "SUBMITTED",
          exam: { class: { facultyId } },
        },
        question: { topic: { not: null } },
      },
      select: {
        isCorrect: true,
        question: { select: { topic: true } },
      },
    }),
    // Recent submissions
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", exam: { class: { facultyId } } },
      orderBy: { enteredAt: "desc" },
      take: 5,
      select: {
        id: true,
        percent: true,
        passed: true,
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

  // Avg score and pass rate
  const totalSubmitted = submittedAttempts.length;
  const avgPercent =
    totalSubmitted > 0
      ? submittedAttempts.reduce((s, a) => s + (a.percent ?? 0), 0) / totalSubmitted
      : null;
  const passRate =
    totalSubmitted > 0
      ? (submittedAttempts.filter((a) => a.passed).length / totalSubmitted) * 100
      : null;

  // Cross-exam topic weakness aggregation (rule-based, no AI)
  // Only uses AttemptAnswer.isCorrect — correctChoice is never fetched
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of rawAnswers) {
    const topic = ans.question.topic;
    if (!topic) continue;
    const entry = topicMap.get(topic) ?? { correct: 0, total: 0 };
    entry.total += 1;
    if (ans.isCorrect) entry.correct += 1;
    topicMap.set(topic, entry);
  }
  const topicWeakness = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({
      topic,
      percent: total > 0 ? (correct / total) * 100 : 0,
    }))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 5);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Dashboard</h1>
        <p className="body-text">Overview of your classes and examinations.</p>
      </div>

      {/* Row 1: 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Classes</div>
            <div className="text-2xl font-bold">{classCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Exams</div>
            <div className="text-2xl font-bold">{examCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Pending Scoring</div>
            <div
              className={`text-2xl font-bold ${
                pendingCount > 0 ? "text-amber-600" : ""
              }`}
            >
              {pendingCount}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Avg Score</div>
            <div className="text-2xl font-bold">
              {avgPercent != null ? `${Math.round(avgPercent)}%` : "—"}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Pass Rate</div>
            <div className="text-2xl font-bold">
              {passRate != null ? `${Math.round(passRate)}%` : "—"}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Row 2: Needs Attention + Topic Weakness */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Needs Attention</h2>
          </CardHeader>
          <CardBody>
            {needsAttentionExams.length === 0 ? (
              <p className="text-sm text-slate-400">
                All exams are published and have questions.
              </p>
            ) : (
              <div className="space-y-2">
                {needsAttentionExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{ex.title}</p>
                      <p className="text-xs text-slate-400">{ex.class.code}</p>
                    </div>
                    <div className="shrink-0 ml-3 flex gap-1">
                      {ex._count.questions === 0 && (
                        <Badge variant="danger">0 questions</Badge>
                      )}
                      {ex.status === "DRAFT" && ex._count.questions > 0 && (
                        <Badge variant="draft">Draft</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Topic Weakness</h2>
          </CardHeader>
          <CardBody>
            {topicWeakness.length === 0 ? (
              <p className="text-sm text-slate-400">
                No topic data yet. Topics appear after students submit attempts.
              </p>
            ) : (
              <div className="space-y-2">
                {topicWeakness.map(({ topic, percent }) => (
                  <div
                    key={topic}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-slate-700 truncate mr-2">{topic}</span>
                    <Badge variant={topicVariant(percent)}>
                      {Math.round(percent)}%
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Row 3: Recent Submissions (full width) */}
      <Card>
        <CardHeader>
          <h2 className="font-medium">Recent Submissions</h2>
        </CardHeader>
        <CardBody>
          {recentSubmissions.length === 0 ? (
            <p className="text-sm text-slate-400">No submissions yet.</p>
          ) : (
            <div className="space-y-2">
              {recentSubmissions.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {a.student.lastName}, {a.student.firstName}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      {a.exam.class.code} · {a.exam.title}
                    </p>
                  </div>
                  <div className="text-right shrink-0 ml-3 flex items-center gap-2">
                    <span className="text-xs font-medium tabular-nums">
                      {a.percent != null ? `${Math.round(a.percent)}%` : "—"}
                    </span>
                    <Badge variant={a.passed ? "success" : "danger"}>
                      {a.passed ? "Passed" : "Failed"}
                    </Badge>
                    <span className="text-xs text-slate-400">
                      {a.enteredAt ? relativeTime(a.enteredAt) : "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Run TypeScript check**

Run:
```bash
npx tsc --noEmit
```
Expected: no errors. Common issues to watch for:
- `question.topic` is `String | null` — the `where: { topic: { not: null } }` filter narrows it at the DB level but TypeScript still types it as `string | null`. If you see a type error on `topic`, add `if (!topic) continue;` in the aggregation loop (already included in the code above).
- If `select` on a nested relation gives a type error, try switching the nested `select` to `include`.

- [ ] **Step 4: Commit**

```bash
git add src/app/(faculty)/faculty/page.tsx
git commit -m "feat: faculty dashboard — 5-stat grid, needs-attention, cross-exam topic weakness, recent submissions"
```

---

## Task 3: Build Verification

**Files:** None (verification only)

- [ ] **Step 1: Run full TypeScript check**

Run:
```bash
npx tsc --noEmit
```
Expected: `Exit code 0`, no output.

- [ ] **Step 2: Run Next.js production build**

Run:
```bash
npx next build
```
Expected: build completes with `✓ Compiled successfully` (or equivalent). No TypeScript errors, no missing module errors.

If the build fails, check:
1. Any `import` statements referencing modules that no longer exist (e.g., `Link` was removed from faculty page — make sure it's not still imported)
2. Any Prisma query using `_count._all` where the actual generated type uses `_count.id` — fix by changing the `groupBy` option to match

- [ ] **Step 3: Commit if any fixes were needed**

If you had to fix anything to make the build pass:
```bash
git add -A
git commit -m "fix: resolve build errors from dashboard modernization"
```

If the build passed clean in Step 2, no commit needed here.
