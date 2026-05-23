# Auditly Slice 2 — Student Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a fully functional student portal with exam history, detailed results (no answer key exposure), faculty feedback viewing, DB-backed notifications with unread badge, rule-based analytics (topic breakdown + score trend), and a print-friendly result export.

**Architecture:** All new API routes follow the established pattern (`requireRole` + Prisma + Zod + `jsonError`). Student-facing API routes live under `/api/student/*` and gate on `role === "STUDENT"` + ownership. Faculty feedback routes extend `/api/attempts/[id]/feedback`. Schema changes are purely additive (two new columns, one new model). No existing faculty or auth code is modified except the submit route (which gains a notification side-effect) and the faculty attempt page (which gains a feedback form section).

**Tech Stack:** Next.js 14 App Router, TypeScript 5, Tailwind CSS 3, Prisma 5.18 + SQLite, jose JWT, argon2, Zod, vitest.

---

## File Map

**New files:**
- `prisma/migrations/...` — `add_topic_feedback` migration (auto-generated)
- `src/app/(student)/student/layout.tsx` — student shell (auth guard, header, nav)
- `src/app/(student)/student/page.tsx` — student dashboard
- `src/app/(student)/student/exams/page.tsx` — exam history list
- `src/app/(student)/student/exams/[attemptId]/page.tsx` — exam detail (no answer keys)
- `src/app/(student)/student/exams/[attemptId]/print/page.tsx` — print/PDF layout
- `src/components/TrendChart.tsx` — pure-SVG sparkline
- `src/components/NotificationBell.tsx` — client component with dropdown
- `src/app/api/student/dashboard/route.ts`
- `src/app/api/student/attempts/route.ts`
- `src/app/api/student/attempts/[id]/route.ts`
- `src/app/api/student/notifications/route.ts`
- `src/app/api/student/notifications/[id]/route.ts`
- `src/app/api/attempts/[id]/feedback/route.ts`
- `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx`
- `tests/api/student.test.ts`

**Modified files:**
- `prisma/schema.prisma` — add `Question.topic`, `AttemptFeedback` model, back-relations
- `src/app/api/attempts/[id]/submit/route.ts` — add notification creation on submit
- `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` — add feedback section

---

### Task 1: Schema migration — add Question.topic + AttemptFeedback

**Files:**
- Modify: `prisma/schema.prisma`
- Create: migration via `npx prisma migrate dev`

- [ ] **Step 1: Add `topic` field to `Question` and new `AttemptFeedback` model**

Edit `prisma/schema.prisma`. Add `topic String?` to the Question model and back-relations, then add the new AttemptFeedback model and back-relations on ExamAttempt and FacultyProfile:

```prisma
model Question {
  id            String @id @default(cuid())
  examId        String
  exam          Exam   @relation(fields: [examId], references: [id], onDelete: Cascade)
  number        Int
  prompt        String
  choiceA       String
  choiceB       String
  choiceC       String
  choiceD       String
  choiceE       String
  correctChoice String // "A" | "B" | "C" | "D" | "E"
  topic         String?

  attemptAnswers AttemptAnswer[]

  @@unique([examId, number])
}
```

Add `feedback AttemptFeedback?` to `ExamAttempt`:
```prisma
model ExamAttempt {
  id                 String          @id @default(cuid())
  examId             String
  exam               Exam            @relation(fields: [examId], references: [id], onDelete: Cascade)
  studentId          String
  student            StudentProfile  @relation(fields: [studentId], references: [id])
  score              Int?
  percent            Float?
  passed             Boolean?
  enteredByFacultyId String?
  enteredBy          FacultyProfile? @relation("enteredBy", fields: [enteredByFacultyId], references: [id])
  enteredAt          DateTime?
  status             String          @default("IN_PROGRESS")

  answers  AttemptAnswer[]
  feedback AttemptFeedback?

  @@unique([examId, studentId])
  @@index([examId])
}
```

Add `feedbacks AttemptFeedback[]` to `FacultyProfile`:
```prisma
model FacultyProfile {
  id         String  @id @default(cuid())
  userId     String  @unique
  user       User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  firstName  String
  lastName   String
  employeeId String  @unique

  classes         Class[]
  enteredAttempts ExamAttempt[] @relation("enteredBy")
  feedbacks       AttemptFeedback[]
}
```

New model at end of schema:
```prisma
model AttemptFeedback {
  id              String         @id @default(cuid())
  attemptId       String         @unique
  attempt         ExamAttempt    @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  facultyId       String
  faculty         FacultyProfile @relation(fields: [facultyId], references: [id])
  remarks         String?
  recommendations String?
  remediation     String?
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt
}
```

- [ ] **Step 2: Run migration**

```bash
npx prisma migrate dev --name add_topic_feedback
```

Expected: "Your database is now in sync with your schema." + new migration folder created.

- [ ] **Step 3: Verify generated client includes new fields**

```bash
npx prisma generate
```

Expected: "Generated Prisma Client" with no errors.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(db): add Question.topic + AttemptFeedback model"
```

---

### Task 2: Student layout + routing

**Files:**
- Create: `src/app/(student)/student/layout.tsx`

- [ ] **Step 1: Create the student layout**

Create `src/app/(student)/student/layout.tsx`:
```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppHeader } from "@/components/AppHeader";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STUDENT") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader name={name} role="Student" />
      <main className="max-w-4xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
```

- [ ] **Step 2: Replace the stub dashboard with a loading placeholder**

Replace `src/app/(student)/student/page.tsx` with a server component that will become the dashboard in Task 8. For now, confirm layout works:
```tsx
export default function StudentDashboard() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Dashboard</h1>
      <p className="text-slate-500 text-sm">Loading…</p>
    </div>
  );
}
```

- [ ] **Step 3: Verify layout protects the route**

Start dev server: `npm run dev`, visit `http://localhost:3000/student` without logging in → should redirect to `/login`.

- [ ] **Step 4: Commit**

```bash
git add src/app/(student)/
git commit -m "feat(student): student layout with auth guard"
```

---

### Task 3: Notification creation on exam submit

**Files:**
- Modify: `src/app/api/attempts/[id]/submit/route.ts`

- [ ] **Step 1: Add notification creation inside the submit transaction**

Replace the entire file `src/app/api/attempts/[id]/submit/route.ts` with:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { score, type Choice } from "@/lib/scoring";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: {
      exam: { include: { class: true, questions: true } },
      answers: true,
      student: { include: { user: true } },
    },
  });
  if (!attempt) return jsonError("Attempt not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status === "SUBMITTED") return jsonError("Already submitted", 409);

  const key = new Map<string, Choice>(
    attempt.exam.questions.map((q) => [q.id, q.correctChoice as Choice])
  );
  const result = score(
    attempt.answers.map((a) => ({ questionId: a.questionId, chosen: (a.chosen as Choice | null) })),
    key,
    attempt.exam.passingPercent
  );

  await prisma.$transaction([
    ...result.marked.map((m) =>
      prisma.attemptAnswer.update({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: m.questionId } },
        data: { isCorrect: m.isCorrect },
      })
    ),
    prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        score: result.rawScore,
        percent: result.percent,
        passed: result.passed,
        status: "SUBMITTED",
        enteredAt: new Date(),
        enteredByFacultyId: auth.user.facultyId!,
      },
    }),
    prisma.notification.create({
      data: {
        userId: attempt.student.userId,
        type: "RESULT_RELEASED",
        payload: JSON.stringify({
          examTitle: attempt.exam.title,
          examId: attempt.examId,
          attemptId: attempt.id,
          score: result.rawScore,
          percent: result.percent,
          passed: result.passed,
        }),
      },
    }),
  ]);

  return NextResponse.json({
    attemptId: attempt.id,
    score: result.rawScore,
    percent: result.percent,
    passed: result.passed,
  });
}
```

- [ ] **Step 2: Run existing tests to confirm nothing broke**

```bash
npm test
```

Expected: all 16 tests still pass (the golden-path test covers submit).

- [ ] **Step 3: Commit**

```bash
git add src/app/api/attempts/[id]/submit/route.ts
git commit -m "feat(notifications): create RESULT_RELEASED notification on exam submit"
```

---

### Task 4: Student attempts list API + history page

**Files:**
- Create: `src/app/api/student/attempts/route.ts`
- Create: `src/app/(student)/student/exams/page.tsx`

- [ ] **Step 1: Write the API route**

Create `src/app/api/student/attempts/route.ts`:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId: auth.user.studentId!, status: "SUBMITTED" },
    include: {
      exam: {
        include: {
          class: true,
          class: { include: { faculty: true } },
        },
      },
    },
    orderBy: { enteredAt: "desc" },
  });

  return NextResponse.json({
    attempts: attempts.map((a) => ({
      id: a.id,
      examId: a.examId,
      examTitle: a.exam.title,
      className: a.exam.class.name,
      classCode: a.exam.class.code,
      facultyName: `${a.exam.class.faculty.firstName} ${a.exam.class.faculty.lastName}`,
      score: a.score,
      totalItems: a.exam.totalItems,
      percent: a.percent,
      passed: a.passed,
      date: a.enteredAt,
    })),
  });
}
```

- [ ] **Step 2: Create the exam history page**

Create `src/app/(student)/student/exams/page.tsx`:
```tsx
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { redirect } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function ExamHistoryPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId: user.studentId!, status: "SUBMITTED" },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
    },
    orderBy: { enteredAt: "desc" },
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Exam History</h1>
      <Card>
        <CardHeader><h2 className="font-medium">All Results</h2></CardHeader>
        <CardBody>
          {attempts.length === 0 ? (
            <p className="text-sm text-slate-500">No exam results yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Date</TH>
                    <TH>Exam</TH>
                    <TH>Class</TH>
                    <TH>Faculty</TH>
                    <TH>Score</TH>
                    <TH>%</TH>
                    <TH>Result</TH>
                    <TH></TH>
                  </TR>
                </THead>
                <TBody>
                  {attempts.map((a) => (
                    <TR key={a.id}>
                      <TD>{a.enteredAt ? new Date(a.enteredAt).toLocaleDateString() : "—"}</TD>
                      <TD>{a.exam.title}</TD>
                      <TD>{a.exam.class.code}</TD>
                      <TD>{a.exam.class.faculty.lastName}, {a.exam.class.faculty.firstName}</TD>
                      <TD>{a.score}/{a.exam.totalItems}</TD>
                      <TD>{a.percent?.toFixed(1)}%</TD>
                      <TD>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${a.passed ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                          {a.passed ? "PASS" : "FAIL"}
                        </span>
                      </TD>
                      <TD>
                        <Link href={`/student/exams/${a.id}`} className="text-xs text-blue-600 hover:underline">
                          View →
                        </Link>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/student/attempts/ src/app/(student)/student/exams/page.tsx
git commit -m "feat(student): exam history list page + API"
```

---

### Task 5: Student attempt detail API + page (no answer keys)

**Files:**
- Create: `src/app/api/student/attempts/[id]/route.ts`
- Create: `src/app/(student)/student/exams/[attemptId]/page.tsx`

- [ ] **Step 1: Write the detail API route — no correctChoice exposed**

Create `src/app/api/student/attempts/[id]/route.ts`:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      feedback: true,
    },
  });
  if (!attempt) return jsonError("Not found", 404);
  if (attempt.studentId !== auth.user.studentId) return jsonError("Forbidden", 403);
  if (attempt.status !== "SUBMITTED") return jsonError("Result not available", 403);

  // Build topic breakdown — group answers by question.topic
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const bucket = topicMap.get(topic) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (ans.isCorrect) bucket.correct += 1;
    topicMap.set(topic, bucket);
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({ topic, correct, total }))
    .sort((a, b) => b.correct / b.total - a.correct / a.total);

  return NextResponse.json({
    attempt: {
      id: attempt.id,
      score: attempt.score,
      percent: attempt.percent,
      passed: attempt.passed,
      date: attempt.enteredAt,
    },
    exam: {
      title: attempt.exam.title,
      totalItems: attempt.exam.totalItems,
      passingPercent: attempt.exam.passingPercent,
      className: attempt.exam.class.name,
      classCode: attempt.exam.class.code,
      facultyName: `${attempt.exam.class.faculty.firstName} ${attempt.exam.class.faculty.lastName}`,
    },
    // answer key (correctChoice) is intentionally omitted
    answers: attempt.answers.map((a) => ({
      number: a.question.number,
      topic: a.question.topic ?? null,
      chosen: a.chosen,
      isCorrect: a.isCorrect,
    })),
    topicBreakdown,
    feedback: attempt.feedback
      ? {
          remarks: attempt.feedback.remarks,
          recommendations: attempt.feedback.recommendations,
          remediation: attempt.feedback.remediation,
          createdAt: attempt.feedback.createdAt,
        }
      : null,
  });
}
```

- [ ] **Step 2: Create the exam detail page**

Create `src/app/(student)/student/exams/[attemptId]/page.tsx`:
```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

export default async function ExamDetailPage({ params }: { params: { attemptId: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.studentId !== user.studentId) redirect("/student");
  if (attempt.status !== "SUBMITTED") redirect("/student/exams");

  // Topic breakdown
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
    b.total += 1;
    if (ans.isCorrect) b.correct += 1;
    topicMap.set(topic, b);
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({ topic, correct, total }))
    .sort((a, b) => b.correct / b.total - a.correct / a.total);

  const pct = attempt.percent ?? 0;
  const isPassed = attempt.passed ?? false;

  return (
    <div className="space-y-4">
      <Link href="/student/exams" className="text-sm text-slate-500 hover:underline">← Exam History</Link>
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-semibold">{attempt.exam.title}</h1>
          <p className="text-sm text-slate-500">
            {attempt.exam.class.code} · {attempt.exam.class.faculty.lastName}, {attempt.exam.class.faculty.firstName}
            {attempt.enteredAt ? ` · ${new Date(attempt.enteredAt).toLocaleDateString()}` : ""}
          </p>
        </div>
        <Link
          href={`/student/exams/${params.attemptId}/print`}
          className="text-xs text-blue-600 border border-blue-200 px-3 py-1.5 rounded hover:bg-blue-50"
        >
          Print / Export
        </Link>
      </div>

      {/* Score summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card><CardBody>
          <div className="text-xs text-slate-500">Score</div>
          <div className="text-2xl font-bold">{attempt.score}<span className="text-sm font-normal text-slate-400">/{attempt.exam.totalItems}</span></div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-xs text-slate-500">Percentage</div>
          <div className="text-2xl font-bold">{pct.toFixed(1)}%</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-xs text-slate-500">Passing mark</div>
          <div className="text-2xl font-bold">{attempt.exam.passingPercent}%</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-xs text-slate-500">Result</div>
          <div className={`text-xl font-bold ${isPassed ? "text-green-600" : "text-red-600"}`}>
            {isPassed ? "PASS" : "FAIL"}
          </div>
        </CardBody></Card>
      </div>

      {/* Topic breakdown */}
      {topicBreakdown.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Topic Breakdown</h2>
          </CardHeader>
          <CardBody>
            <div className="space-y-2">
              {topicBreakdown.map(({ topic, correct, total }) => {
                const rate = total > 0 ? (correct / total) * 100 : 0;
                return (
                  <div key={topic}>
                    <div className="flex justify-between text-sm mb-0.5">
                      <span>{topic}</span>
                      <span className="text-slate-500">{correct}/{total} ({rate.toFixed(0)}%)</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${rate >= 75 ? "bg-green-400" : rate >= 50 ? "bg-yellow-400" : "bg-red-400"}`}
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            {topicBreakdown.length > 1 && (
              <div className="mt-3 flex gap-4 text-xs text-slate-500">
                <span className="text-green-600 font-medium">Strongest: {topicBreakdown[0].topic}</span>
                <span className="text-red-500 font-medium">Weakest: {topicBreakdown[topicBreakdown.length - 1].topic}</span>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Answer grid — shows correct/wrong but not the answer key */}
      <Card>
        <CardHeader><h2 className="font-medium">Question Breakdown</h2></CardHeader>
        <CardBody>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {attempt.answers.map((a) => (
              <div
                key={a.id}
                title={`Q${a.question.number}: answered ${a.chosen ?? "—"}`}
                className={`aspect-square flex flex-col items-center justify-center rounded text-xs font-medium border ${
                  a.isCorrect
                    ? "bg-green-50 border-green-200 text-green-700"
                    : a.chosen
                    ? "bg-red-50 border-red-200 text-red-700"
                    : "bg-slate-50 border-slate-200 text-slate-400"
                }`}
              >
                <div className="text-[10px] text-slate-400">{a.question.number}</div>
                <div>{a.chosen ?? "—"}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-4 text-xs text-slate-500">
            <span><span className="inline-block w-3 h-3 rounded bg-green-200 mr-1" />Correct</span>
            <span><span className="inline-block w-3 h-3 rounded bg-red-200 mr-1" />Wrong</span>
            <span><span className="inline-block w-3 h-3 rounded bg-slate-200 mr-1" />Blank</span>
          </div>
        </CardBody>
      </Card>

      {/* Faculty feedback */}
      {attempt.feedback && (
        <Card>
          <CardHeader><h2 className="font-medium">Faculty Feedback</h2></CardHeader>
          <CardBody className="space-y-3">
            {attempt.feedback.remarks && (
              <div>
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Remarks</div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{attempt.feedback.remarks}</p>
              </div>
            )}
            {attempt.feedback.recommendations && (
              <div>
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Recommendations</div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{attempt.feedback.recommendations}</p>
              </div>
            )}
            {attempt.feedback.remediation && (
              <div>
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Remediation Notes</div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{attempt.feedback.remediation}</p>
              </div>
            )}
            <p className="text-xs text-slate-400">
              Added {new Date(attempt.feedback.createdAt).toLocaleDateString()}
            </p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/student/attempts/ src/app/(student)/student/exams/[attemptId]/
git commit -m "feat(student): attempt detail page with topic breakdown (no answer keys)"
```

---

### Task 6: Faculty feedback API

**Files:**
- Create: `src/app/api/attempts/[id]/feedback/route.ts`

- [ ] **Step 1: Write the feedback API (upsert + notify)**

Create `src/app/api/attempts/[id]/feedback/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

const feedbackSchema = z.object({
  remarks: z.string().max(2000).optional(),
  recommendations: z.string().max(2000).optional(),
  remediation: z.string().max(2000).optional(),
});

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: { exam: { include: { class: true } }, feedback: true },
  });
  if (!attempt) return jsonError("Not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  return NextResponse.json({ feedback: attempt.feedback ?? null });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: {
      exam: { include: { class: true } },
      student: { include: { user: true } },
      feedback: true,
    },
  });
  if (!attempt) return jsonError("Not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status !== "SUBMITTED") return jsonError("Attempt not submitted", 400);

  const body = await req.json().catch(() => null);
  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const isNew = !attempt.feedback;
  const feedback = await prisma.attemptFeedback.upsert({
    where: { attemptId: params.id },
    create: {
      attemptId: params.id,
      facultyId: auth.user.facultyId!,
      ...parsed.data,
    },
    update: { ...parsed.data },
  });

  if (isNew) {
    await prisma.notification.create({
      data: {
        userId: attempt.student.userId,
        type: "FEEDBACK_ADDED",
        payload: JSON.stringify({
          examTitle: attempt.exam.title,
          attemptId: attempt.id,
        }),
      },
    });
  }

  return NextResponse.json({ feedback }, { status: isNew ? 201 : 200 });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/attempts/[id]/feedback/
git commit -m "feat(feedback): faculty feedback upsert API with student notification"
```

---

### Task 7: Faculty feedback form on attempt page

**Files:**
- Create: `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx`
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`

- [ ] **Step 1: Read the current attempt page to understand its structure**

Read `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` before editing.

- [ ] **Step 2: Create the FeedbackForm client component**

Create `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx`:
```tsx
"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";

type Props = {
  attemptId: string;
  initial: { remarks?: string | null; recommendations?: string | null; remediation?: string | null } | null;
};

export function FeedbackForm({ attemptId, initial }: Props) {
  const [remarks, setRemarks] = useState(initial?.remarks ?? "");
  const [recommendations, setRecommendations] = useState(initial?.recommendations ?? "");
  const [remediation, setRemediation] = useState(initial?.remediation ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await fetch(`/api/attempts/${attemptId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: remarks || undefined, recommendations: recommendations || undefined, remediation: remediation || undefined }),
      });
      if (!res.ok) throw new Error("Save failed");
      setSaved(true);
    } catch {
      setError("Failed to save feedback.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="remarks">Remarks</Label>
        <textarea
          id="remarks"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Overall observations…"
        />
      </div>
      <div>
        <Label htmlFor="recommendations">Recommendations</Label>
        <textarea
          id="recommendations"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={recommendations}
          onChange={(e) => setRecommendations(e.target.value)}
          placeholder="Suggested next steps…"
        />
      </div>
      <div>
        <Label htmlFor="remediation">Remediation Notes</Label>
        <textarea
          id="remediation"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={remediation}
          onChange={(e) => setRemediation(e.target.value)}
          placeholder="Specific topics to revisit…"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save feedback"}</Button>
        {saved && <span className="text-sm text-green-600">Saved!</span>}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Add feedback section to attempt page**

Read `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`, then add after the AnswerGrid section:

```tsx
// Add import at top of file:
import { FeedbackForm } from "./FeedbackForm";

// Add after the existing Card that wraps AnswerGrid, before the closing </div>:
{attempt.status === "SUBMITTED" && (
  <Card>
    <CardHeader>
      <h2 className="font-medium">Faculty Feedback</h2>
      <p className="text-xs text-slate-500">Visible to the student after saving.</p>
    </CardHeader>
    <CardBody>
      <FeedbackForm attemptId={attempt.id} initial={attempt.feedback ?? null} />
    </CardBody>
  </Card>
)}
```

The attempt Prisma query must also include `feedback` in the include — add `feedback: true` to the existing `include` object. Look at what the page currently queries and update that include.

- [ ] **Step 4: Commit**

```bash
git add src/app/(faculty)/faculty/attempts/[attemptId]/
git commit -m "feat(feedback): faculty feedback form on attempt page"
```

---

### Task 8: Student dashboard API + page

**Files:**
- Create: `src/app/api/student/dashboard/route.ts`
- Modify: `src/app/(student)/student/page.tsx`

- [ ] **Step 1: Write the dashboard API**

Create `src/app/api/student/dashboard/route.ts`:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const studentId = auth.user.studentId!;

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId, status: "SUBMITTED" },
    include: { exam: { include: { class: true } } },
    orderBy: { enteredAt: "asc" },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId: auth.user.id, readAt: null },
  });

  const passCount = attempts.filter((a) => a.passed).length;
  const failCount = attempts.filter((a) => !a.passed).length;
  const overallAvg = attempts.length
    ? attempts.reduce((s, a) => s + (a.percent ?? 0), 0) / attempts.length
    : null;

  const latest = attempts.length ? attempts[attempts.length - 1] : null;
  const scoreTrend = attempts.slice(-10).map((a) => ({
    label: a.exam.title,
    percent: a.percent ?? 0,
    passed: a.passed ?? false,
    date: a.enteredAt,
  }));

  return NextResponse.json({
    overallAvg,
    passCount,
    failCount,
    unreadCount,
    scoreTrend,
    latest: latest
      ? {
          id: latest.id,
          examTitle: latest.exam.title,
          classCode: latest.exam.class.code,
          score: latest.score,
          totalItems: latest.exam.totalItems,
          percent: latest.percent,
          passed: latest.passed,
          date: latest.enteredAt,
        }
      : null,
  });
}
```

- [ ] **Step 2: Write the TrendChart SVG component**

Create `src/components/TrendChart.tsx`:
```tsx
type Point = { label: string; percent: number; passed: boolean };

export function TrendChart({ data }: { data: Point[] }) {
  if (data.length === 0) {
    return <p className="text-sm text-slate-400 text-center py-4">No data yet.</p>;
  }

  const W = 400;
  const H = 100;
  const PAD = 10;
  const chartW = W - PAD * 2;
  const chartH = H - PAD * 2;

  const xs = data.map((_, i) => PAD + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW));
  const ys = data.map((d) => PAD + chartH - (d.percent / 100) * chartH);
  const polyline = xs.map((x, i) => `${x},${ys[i]}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-20">
      {/* 75% passing line */}
      <line
        x1={PAD} y1={PAD + chartH - 0.75 * chartH}
        x2={W - PAD} y2={PAD + chartH - 0.75 * chartH}
        stroke="#e2e8f0" strokeWidth="1" strokeDasharray="4 3"
      />
      <polyline fill="none" stroke="#3b82f6" strokeWidth="2" points={polyline} strokeLinejoin="round" />
      {data.map((d, i) => (
        <circle
          key={i}
          cx={xs[i]}
          cy={ys[i]}
          r={4}
          fill={d.passed ? "#22c55e" : "#ef4444"}
          title={`${d.label}: ${d.percent.toFixed(1)}%`}
        />
      ))}
    </svg>
  );
}
```

- [ ] **Step 3: Replace the stub dashboard with the full implementation**

Replace `src/app/(student)/student/page.tsx`:
```tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TrendChart } from "@/components/TrendChart";

export default async function StudentDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const studentId = user.studentId!;
  const attempts = await prisma.examAttempt.findMany({
    where: { studentId, status: "SUBMITTED" },
    include: { exam: { include: { class: true } } },
    orderBy: { enteredAt: "asc" },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, readAt: null },
  });

  const passCount = attempts.filter((a) => a.passed).length;
  const failCount = attempts.filter((a) => !a.passed).length;
  const overallAvg = attempts.length
    ? attempts.reduce((s, a) => s + (a.percent ?? 0), 0) / attempts.length
    : null;

  const latest = attempts.length ? attempts[attempts.length - 1] : null;
  const scoreTrend = attempts.slice(-10).map((a) => ({
    label: a.exam.title,
    percent: a.percent ?? 0,
    passed: a.passed ?? false,
  }));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">
            Welcome, {user.firstName ?? user.email}
          </h1>
          <p className="text-sm text-slate-500">Student Dashboard</p>
        </div>
        {unreadCount > 0 && (
          <Link
            href="/student/notifications"
            className="flex items-center gap-1.5 text-sm text-blue-600 border border-blue-200 px-3 py-1.5 rounded-full hover:bg-blue-50"
          >
            <span className="inline-flex items-center justify-center w-5 h-5 bg-blue-600 text-white text-xs rounded-full">{unreadCount}</span>
            Notifications
          </Link>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card><CardBody>
          <div className="text-xs text-slate-500">Overall Average</div>
          <div className="text-2xl font-bold">{overallAvg !== null ? `${overallAvg.toFixed(1)}%` : "—"}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-xs text-slate-500">Exams Taken</div>
          <div className="text-2xl font-bold">{attempts.length}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-xs text-slate-500">Passed</div>
          <div className="text-2xl font-bold text-green-600">{passCount}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-xs text-slate-500">Failed</div>
          <div className="text-2xl font-bold text-red-500">{failCount}</div>
        </CardBody></Card>
      </div>

      {/* Latest exam */}
      {latest ? (
        <Card>
          <CardHeader><h2 className="font-medium">Latest Result</h2></CardHeader>
          <CardBody>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">{latest.exam.title}</p>
                <p className="text-xs text-slate-500">{latest.exam.class.code} · {latest.enteredAt ? new Date(latest.enteredAt).toLocaleDateString() : ""}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold">{latest.percent?.toFixed(1)}%</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${latest.passed ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {latest.passed ? "PASS" : "FAIL"}
                </span>
                <Link href={`/student/exams/${latest.id}`} className="text-xs text-blue-600 hover:underline">
                  View →
                </Link>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card><CardBody>
          <p className="text-sm text-slate-500 text-center py-4">No exam results yet. Your results will appear here once your faculty submits your scores.</p>
        </CardBody></Card>
      )}

      {/* Score trend */}
      {scoreTrend.length > 1 && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Score Trend</h2>
            <p className="text-xs text-slate-400">Last {scoreTrend.length} exams · dashed line = 75% passing</p>
          </CardHeader>
          <CardBody>
            <TrendChart data={scoreTrend} />
          </CardBody>
        </Card>
      )}

      <Link href="/student/exams" className="block text-center text-sm text-blue-600 hover:underline">
        View all exam history →
      </Link>
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add src/app/api/student/dashboard/ src/app/(student)/student/page.tsx src/components/TrendChart.tsx
git commit -m "feat(student): dashboard with stats, trend chart, latest result"
```

---

### Task 9: Notifications API + bell component

**Files:**
- Create: `src/app/api/student/notifications/route.ts`
- Create: `src/app/api/student/notifications/[id]/route.ts`
- Create: `src/components/NotificationBell.tsx`
- Create: `src/app/(student)/student/notifications/page.tsx`
- Modify: `src/app/(student)/student/layout.tsx`

- [ ] **Step 1: Notification list API**

Create `src/app/api/student/notifications/route.ts`:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const notifications = await prisma.notification.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    notifications: notifications.map((n) => ({
      id: n.id,
      type: n.type,
      payload: JSON.parse(n.payload),
      readAt: n.readAt,
      createdAt: n.createdAt,
    })),
    unreadCount: notifications.filter((n) => !n.readAt).length,
  });
}
```

- [ ] **Step 2: Mark-as-read API**

Create `src/app/api/student/notifications/[id]/route.ts`:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function PATCH(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const n = await prisma.notification.findUnique({ where: { id: params.id } });
  if (!n) return jsonError("Not found", 404);
  if (n.userId !== auth.user.id) return jsonError("Forbidden", 403);
  if (n.readAt) return NextResponse.json({ ok: true }); // already read

  await prisma.notification.update({ where: { id: params.id }, data: { readAt: new Date() } });
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 3: Create the NotificationBell client component**

Create `src/components/NotificationBell.tsx`:
```tsx
"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type NotifPayload = { examTitle?: string; attemptId?: string };
type Notif = { id: string; type: string; payload: NotifPayload; readAt: string | null; createdAt: string };

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/student/notifications")
      .then((r) => r.json())
      .then((d) => { setNotifs(d.notifications ?? []); setUnread(d.unreadCount ?? 0); })
      .catch(() => {});
  }, [userId]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function markRead(id: string) {
    await fetch(`/api/student/notifications/${id}`, { method: "PATCH" });
    setNotifs((prev) => prev.map((n) => n.id === id ? { ...n, readAt: new Date().toISOString() } : n));
    setUnread((prev) => Math.max(0, prev - 1));
  }

  function label(n: Notif) {
    if (n.type === "RESULT_RELEASED") return `Result released: ${n.payload.examTitle ?? "exam"}`;
    if (n.type === "FEEDBACK_ADDED") return `Feedback added: ${n.payload.examTitle ?? "exam"}`;
    return "Notification";
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative flex items-center justify-center w-9 h-9 rounded-full hover:bg-slate-100"
        aria-label="Notifications"
      >
        <svg className="w-5 h-5 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-1 w-80 bg-white rounded-lg shadow-lg border border-slate-200 z-50 max-h-96 overflow-y-auto">
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-medium">Notifications</span>
            {unread > 0 && (
              <span className="text-xs text-slate-400">{unread} unread</span>
            )}
          </div>
          {notifs.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No notifications.</p>
          ) : (
            notifs.map((n) => (
              <div
                key={n.id}
                className={`px-4 py-3 border-b border-slate-50 last:border-0 ${!n.readAt ? "bg-blue-50" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-slate-700 truncate">{label(n)}</p>
                    <p className="text-xs text-slate-400">{new Date(n.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {n.payload.attemptId && (
                      <Link
                        href={`/student/exams/${n.payload.attemptId}`}
                        className="text-xs text-blue-600 hover:underline"
                        onClick={() => { markRead(n.id); setOpen(false); }}
                      >
                        View
                      </Link>
                    )}
                    {!n.readAt && (
                      <button
                        onClick={() => markRead(n.id)}
                        className="text-xs text-slate-400 hover:text-slate-600 ml-2"
                      >
                        ✓
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Create the notifications list page**

Create `src/app/(student)/student/notifications/page.tsx`:
```tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import Link from "next/link";

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  function label(type: string, payload: { examTitle?: string }) {
    if (type === "RESULT_RELEASED") return `Result released: ${payload.examTitle ?? "exam"}`;
    if (type === "FEEDBACK_ADDED") return `Feedback added: ${payload.examTitle ?? "exam"}`;
    return type;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Notifications</h1>
      <Card>
        <CardHeader><h2 className="font-medium">Recent</h2></CardHeader>
        <CardBody>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500">No notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.map((n) => {
                const payload = JSON.parse(n.payload) as { examTitle?: string; attemptId?: string };
                return (
                  <div key={n.id} className={`py-3 flex items-center justify-between gap-3 ${!n.readAt ? "font-medium" : ""}`}>
                    <div>
                      <p className="text-sm">{label(n.type, payload)}</p>
                      <p className="text-xs text-slate-400">{new Date(n.createdAt).toLocaleDateString()}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {!n.readAt && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                      {payload.attemptId && (
                        <Link href={`/student/exams/${payload.attemptId}`} className="text-xs text-blue-600 hover:underline shrink-0">
                          View →
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
```

- [ ] **Step 5: Wire NotificationBell into student layout**

Update `src/app/(student)/student/layout.tsx`. The bell needs the user id to trigger re-fetch. Update the AppHeader with a bell beside it, or update the layout to render the bell separately. Replace the layout with:
```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { NotificationBell } from "@/components/NotificationBell";
import { AppHeader } from "@/components/AppHeader";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STUDENT") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="font-semibold">AUDITLY</div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600 hidden sm:block">{name} (Student)</span>
            <NotificationBell userId={user.id} />
            <form action="/api/auth/logout" method="POST">
              <button type="submit" className="text-sm text-slate-500 hover:text-slate-800 border border-slate-200 px-3 py-1.5 rounded">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add src/app/api/student/notifications/ src/components/NotificationBell.tsx src/app/(student)/student/notifications/ src/app/(student)/student/layout.tsx
git commit -m "feat(notifications): notification bell, list page, mark-as-read API"
```

---

### Task 10: Print/PDF export

**Files:**
- Create: `src/app/(student)/student/exams/[attemptId]/print/page.tsx`

- [ ] **Step 1: Create the print page**

Create `src/app/(student)/student/exams/[attemptId]/print/page.tsx`:
```tsx
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export default async function PrintPage({ params }: { params: { attemptId: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      student: true,
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.studentId !== user.studentId) redirect("/student");
  if (attempt.status !== "SUBMITTED") redirect("/student/exams");

  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
    b.total += 1;
    if (ans.isCorrect) b.correct += 1;
    topicMap.set(topic, b);
  }
  const topicBreakdown = Array.from(topicMap.entries()).sort(
    (a, b) => b[1].correct / b[1].total - a[1].correct / a[1].total
  );

  return (
    <>
      <style>{`
        @media print { .no-print { display: none !important; } body { background: white; } }
        body { font-family: sans-serif; margin: 0; }
      `}</style>

      <div className="no-print fixed top-4 right-4 z-10">
        <button
          onClick={() => window.print()}
          className="bg-blue-600 text-white text-sm px-4 py-2 rounded shadow"
        >
          Print / Save as PDF
        </button>
      </div>

      <div className="max-w-2xl mx-auto p-8 text-sm">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold">AUDITLY — Exam Result</h1>
          <p className="text-gray-500">Polytechnic University of the Philippines — Lopez Campus</p>
        </div>

        <table className="w-full mb-6 text-sm">
          <tbody>
            <tr><td className="font-medium w-1/3 pb-1">Student</td><td>{attempt.student.lastName}, {attempt.student.firstName} ({attempt.student.studentNumber})</td></tr>
            <tr><td className="font-medium pb-1">Exam</td><td>{attempt.exam.title}</td></tr>
            <tr><td className="font-medium pb-1">Class</td><td>{attempt.exam.class.name} ({attempt.exam.class.code})</td></tr>
            <tr><td className="font-medium pb-1">Faculty</td><td>{attempt.exam.class.faculty.lastName}, {attempt.exam.class.faculty.firstName}</td></tr>
            <tr><td className="font-medium pb-1">Date</td><td>{attempt.enteredAt ? new Date(attempt.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" }) : "—"}</td></tr>
          </tbody>
        </table>

        <div className="grid grid-cols-3 gap-4 mb-6 text-center">
          <div className="border rounded p-3">
            <div className="text-gray-500 text-xs">Score</div>
            <div className="text-2xl font-bold">{attempt.score}/{attempt.exam.totalItems}</div>
          </div>
          <div className="border rounded p-3">
            <div className="text-gray-500 text-xs">Percentage</div>
            <div className="text-2xl font-bold">{attempt.percent?.toFixed(2)}%</div>
          </div>
          <div className="border rounded p-3">
            <div className="text-gray-500 text-xs">Result</div>
            <div className={`text-2xl font-bold ${attempt.passed ? "text-green-600" : "text-red-600"}`}>{attempt.passed ? "PASSED" : "FAILED"}</div>
            <div className="text-gray-400 text-xs">Passing: {attempt.exam.passingPercent}%</div>
          </div>
        </div>

        {topicBreakdown.length > 0 && (
          <>
            <h2 className="font-semibold text-sm mb-2">Topic Breakdown</h2>
            <table className="w-full border text-xs mb-6">
              <thead><tr className="bg-gray-50"><th className="text-left p-2 border-b">Topic</th><th className="text-right p-2 border-b">Correct</th><th className="text-right p-2 border-b">Total</th><th className="text-right p-2 border-b">%</th></tr></thead>
              <tbody>
                {topicBreakdown.map(([topic, { correct, total }]) => (
                  <tr key={topic} className="border-b">
                    <td className="p-2">{topic}</td>
                    <td className="p-2 text-right">{correct}</td>
                    <td className="p-2 text-right">{total}</td>
                    <td className="p-2 text-right">{((correct / total) * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {attempt.feedback && (
          <>
            <h2 className="font-semibold text-sm mb-2">Faculty Feedback</h2>
            {attempt.feedback.remarks && <><p className="text-xs font-medium text-gray-500 mb-0.5">Remarks</p><p className="mb-3 whitespace-pre-wrap">{attempt.feedback.remarks}</p></>}
            {attempt.feedback.recommendations && <><p className="text-xs font-medium text-gray-500 mb-0.5">Recommendations</p><p className="mb-3 whitespace-pre-wrap">{attempt.feedback.recommendations}</p></>}
            {attempt.feedback.remediation && <><p className="text-xs font-medium text-gray-500 mb-0.5">Remediation Notes</p><p className="mb-3 whitespace-pre-wrap">{attempt.feedback.remediation}</p></>}
          </>
        )}

        <p className="text-gray-400 text-xs mt-8 text-center">Generated by AUDITLY · {new Date().toLocaleDateString()}</p>
      </div>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/(student)/student/exams/[attemptId]/print/
git commit -m "feat(student): print/PDF export for exam result"
```

---

### Task 11: Tests for student routes

**Files:**
- Create: `tests/api/student.test.ts`

- [ ] **Step 1: Write student-specific integration tests**

Create `tests/api/student.test.ts`:
```ts
import { describe, it, beforeAll, expect } from "vitest";
import { PrismaClient } from "@prisma/client";
import { jsonReq, captureSessionCookie, clearTestCookies } from "./_helpers";
import { hashPassword } from "@/lib/password";

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { GET as attemptsGET } from "@/app/api/student/attempts/route";
import { GET as attemptDetailGET } from "@/app/api/student/attempts/[id]/route";
import { GET as notificationsGET } from "@/app/api/student/notifications/route";
import { PATCH as notifPATCH } from "@/app/api/student/notifications/[id]/route";
import { POST as feedbackPOST, GET as feedbackGET } from "@/app/api/attempts/[id]/feedback/route";

// These tests run against the SAME temp DB as golden-path.test.ts (same setup file),
// so we create fresh data in beforeAll without wiping shared tables.

let studentCookie = "";
let facultyCookie = "";
let attemptId = "";
let studentUserId = "";

beforeAll(async () => {
  const prisma = new PrismaClient();
  const pw = await hashPassword("password123");

  // Clean slate for this test
  await prisma.attemptAnswer.deleteMany();
  await prisma.examAttempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.attemptFeedback.deleteMany();
  await prisma.facultyProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.user.deleteMany();

  const year = await prisma.academicYear.create({
    data: { label: "2025-2026", startsOn: new Date(), endsOn: new Date(), isActive: true },
  });

  const faculty = await prisma.user.create({
    data: {
      email: "faculty@student.test",
      passwordHash: pw,
      role: "FACULTY",
      faculty: { create: { firstName: "Test", lastName: "Faculty", employeeId: "EMP-ST" } },
    },
    include: { faculty: true },
  });

  const klass = await prisma.class.create({
    data: {
      name: "Test Class",
      code: "TC-1",
      facultyId: faculty.faculty!.id,
      academicYearId: year.id,
    },
  });

  const studentUser = await prisma.user.create({
    data: {
      email: "student@student.test",
      passwordHash: pw,
      role: "STUDENT",
      student: { create: { firstName: "Test", lastName: "Student", studentNumber: "S-T001", yearLevel: 4 } },
    },
    include: { student: true },
  });
  studentUserId = studentUser.id;

  await prisma.classEnrollment.create({
    data: { classId: klass.id, studentId: studentUser.student!.id },
  });

  const exam = await prisma.exam.create({
    data: {
      classId: klass.id,
      title: "Test Exam",
      passingPercent: 75,
      status: "PUBLISHED",
      totalItems: 5,
    },
  });

  const questions = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      prisma.question.create({
        data: {
          examId: exam.id,
          number: i + 1,
          prompt: `Q${i + 1}`,
          choiceA: "A", choiceB: "B", choiceC: "C", choiceD: "D", choiceE: "E",
          correctChoice: "A",
          topic: i < 3 ? "Topic A" : "Topic B",
        },
      })
    )
  );

  const attempt = await prisma.examAttempt.create({
    data: { examId: exam.id, studentId: studentUser.student!.id },
  });
  attemptId = attempt.id;

  // Insert answers + score manually (bypass the HTTP layer for setup speed)
  await prisma.$transaction([
    ...questions.map((q, i) =>
      prisma.attemptAnswer.create({
        data: {
          attemptId: attempt.id,
          questionId: q.id,
          chosen: i < 4 ? "A" : "B",
          isCorrect: i < 4,
        },
      })
    ),
    prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        score: 4,
        percent: 80,
        passed: true,
        status: "SUBMITTED",
        enteredAt: new Date(),
        enteredByFacultyId: faculty.faculty!.id,
      },
    }),
    prisma.notification.create({
      data: {
        userId: studentUser.id,
        type: "RESULT_RELEASED",
        payload: JSON.stringify({ examTitle: "Test Exam", examId: exam.id, attemptId: attempt.id }),
      },
    }),
  ]);

  await prisma.$disconnect();
});

describe("student portal", () => {
  it("student can log in", async () => {
    clearTestCookies();
    const res = await loginPOST(jsonReq("/api/auth/login", "POST", {
      email: "student@student.test", password: "password123",
    }));
    expect(res.status).toBe(200);
    studentCookie = captureSessionCookie(res);
    expect(studentCookie).not.toBe("");
  });

  it("faculty can log in", async () => {
    clearTestCookies();
    const res = await loginPOST(jsonReq("/api/auth/login", "POST", {
      email: "faculty@student.test", password: "password123",
    }));
    expect(res.status).toBe(200);
    facultyCookie = captureSessionCookie(res);
  });

  it("student can list their attempts", async () => {
    const res = await attemptsGET(jsonReq("/api/student/attempts", "GET", undefined, studentCookie));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.attempts).toHaveLength(1);
    expect(body.attempts[0].percent).toBeCloseTo(80, 4);
  });

  it("faculty cannot access student attempts list", async () => {
    const res = await attemptsGET(jsonReq("/api/student/attempts", "GET", undefined, facultyCookie));
    expect(res.status).toBe(403);
  });

  it("student can view attempt detail — no correctChoice in response", async () => {
    const res = await attemptDetailGET(
      jsonReq(`/api/student/attempts/${attemptId}`, "GET", undefined, studentCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.attempt.score).toBe(4);
    expect(body.attempt.percent).toBeCloseTo(80, 4);
    expect(body.attempt.passed).toBe(true);
    // Verify answer key is not exposed
    for (const ans of body.answers) {
      expect(ans).not.toHaveProperty("correctChoice");
    }
    // Topic breakdown present
    expect(body.topicBreakdown.length).toBeGreaterThan(0);
    expect(body.feedback).toBeNull();
  });

  it("faculty cannot view another student's detail via student API", async () => {
    const res = await attemptDetailGET(
      jsonReq(`/api/student/attempts/${attemptId}`, "GET", undefined, facultyCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(403);
  });

  it("faculty can add feedback", async () => {
    const res = await feedbackPOST(
      jsonReq(`/api/attempts/${attemptId}/feedback`, "POST", {
        remarks: "Good effort.",
        recommendations: "Review Topic B.",
        remediation: "Practice questions 4–5.",
      }, facultyCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.feedback.remarks).toBe("Good effort.");
  });

  it("faculty can update feedback (idempotent upsert)", async () => {
    const res = await feedbackPOST(
      jsonReq(`/api/attempts/${attemptId}/feedback`, "POST", {
        remarks: "Updated remarks.",
      }, facultyCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feedback.remarks).toBe("Updated remarks.");
  });

  it("student sees feedback on detail after it is added", async () => {
    const res = await attemptDetailGET(
      jsonReq(`/api/student/attempts/${attemptId}`, "GET", undefined, studentCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feedback).not.toBeNull();
    expect(body.feedback.remarks).toBe("Updated remarks.");
  });

  it("student can list notifications (includes RESULT_RELEASED)", async () => {
    const res = await notificationsGET(
      jsonReq("/api/student/notifications", "GET", undefined, studentCookie)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const types = body.notifications.map((n: { type: string }) => n.type);
    expect(types).toContain("RESULT_RELEASED");
    expect(body.unreadCount).toBeGreaterThanOrEqual(1);
  });

  it("student can mark a notification as read", async () => {
    // First get notifications to find an unread id
    const listRes = await notificationsGET(
      jsonReq("/api/student/notifications", "GET", undefined, studentCookie)
    );
    const list = await listRes.json();
    const unread = list.notifications.find((n: { readAt: string | null }) => !n.readAt);
    expect(unread).toBeDefined();

    const patchRes = await notifPATCH(
      jsonReq(`/api/student/notifications/${unread.id}`, "PATCH", undefined, studentCookie),
      { params: { id: unread.id } }
    );
    expect(patchRes.status).toBe(200);

    // Confirm now read
    const afterRes = await notificationsGET(
      jsonReq("/api/student/notifications", "GET", undefined, studentCookie)
    );
    const afterList = await afterRes.json();
    const nowRead = afterList.notifications.find((n: { id: string }) => n.id === unread.id);
    expect(nowRead.readAt).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run all tests**

```bash
npm test
```

Expected: all tests pass (existing 16 + the new student tests). If failures occur, read the error and fix the relevant route or test helper.

- [ ] **Step 3: Commit**

```bash
git add tests/api/student.test.ts
git commit -m "test(student): student portal integration tests — auth, detail, feedback, notifications"
```

---

### Task 12: Build check + nav links

**Files:**
- Modify: `src/app/(student)/student/layout.tsx` (add nav links)

- [ ] **Step 1: Add navigation links to student layout**

In `src/app/(student)/student/layout.tsx`, add a nav bar below the header:
```tsx
// Add below the header element, before <main>:
<nav className="border-b border-slate-100 bg-white">
  <div className="max-w-4xl mx-auto px-4">
    <div className="flex gap-1 text-sm">
      <Link href="/student" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">Dashboard</Link>
      <Link href="/student/exams" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">Exam History</Link>
      <Link href="/student/notifications" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">Notifications</Link>
    </div>
  </div>
</nav>
```

Also add `import Link from "next/link";` at the top if not already present.

- [ ] **Step 2: Type-check and build**

```bash
npx tsc --noEmit && npm run build
```

Expected: clean TypeScript + build with no errors. If there are TS errors, fix them (common: missing `import Link`, unused variables, type mismatches in Prisma includes).

- [ ] **Step 3: Final smoke — seed and dev test**

```bash
npm run db:reset
npm run dev
```

Log in as the student (`student@auditly.local` / `password123` per seed). Verify:
1. Dashboard loads with empty states
2. `/student/exams` shows table (empty)
3. Notification bell is present
4. No console errors

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "feat(student): nav links + Slice 2 complete — student portal, feedback, notifications, analytics"
```
