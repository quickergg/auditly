# Auditly UI/UX Modernization — Phase 3: All Remaining Pages

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the Auditly design system to every remaining page — login, all faculty pages, all admin pages, all student pages, and account pages — so the platform is visually consistent end-to-end.

**Architecture:** Each task targets one page or closely related set of files. The pattern is always the same: replace indigo with brand/navy tokens, upgrade flat components to use Phase 1 primitives (StatCard, FormField, EmptyState, Card/CardFooter, upgraded Table), and add motion classes where appropriate. No new data fetching.

**Prerequisite:** Phases 1 and 2 must be complete.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Tailwind CSS, all components from Phase 1

---

## File Map

| File | Action |
|---|---|
| `src/app/(auth)/login/page.tsx` | Rewrite — two-panel layout |
| `src/app/(auth)/login/LoginForm.tsx` | Upgrade — FormField, brand tokens |
| `src/app/(faculty)/faculty/classes/page.tsx` | Upgrade — card grid, hoverable cards |
| `src/app/(faculty)/faculty/classes/[classId]/page.tsx` | Upgrade — two-section layout |
| `src/app/(faculty)/faculty/classes/[classId]/new-exam/NewExamForm.tsx` | Upgrade — FormField |
| `src/app/(faculty)/faculty/classes/[classId]/new-exam/page.tsx` | Upgrade — card wrapper |
| `src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx` | Upgrade — table, inline panel |
| `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` | Upgrade — brand tokens, table |
| `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx` (if exists) | Upgrade — status chips |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Upgrade — StatCards, chart colors |
| `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` | Upgrade — two-column |
| `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx` | Upgrade — brand tokens |
| `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx` | Upgrade — FormField |
| `src/app/(faculty)/faculty/notifications/page.tsx` | Upgrade — notification list pattern |
| `src/app/(admin)/admin/users/page.tsx` | Upgrade — tabs, compact table |
| `src/app/(admin)/admin/users/FacultyList.tsx` | Upgrade — compact table, brand tokens |
| `src/app/(admin)/admin/users/StudentList.tsx` | Upgrade — compact table, search |
| `src/app/(admin)/admin/academic-years/page.tsx` | Upgrade — year list card |
| `src/app/(student)/student/exams/page.tsx` | Upgrade — filter toggles, card list |
| `src/app/(student)/student/exams/[attemptId]/page.tsx` | Upgrade — score hero, answer grid |
| `src/app/(student)/student/notifications/page.tsx` | Upgrade — notification list pattern |
| `src/app/(account)/account/profile/page.tsx` | Upgrade — avatar block, info card |
| `src/app/(account)/account/change-password/ChangePasswordForm.tsx` | Upgrade — FormField |
| `src/app/(account)/account/change-password/page.tsx` | Upgrade — card wrapper |

---

## Task 1: Login page — two-panel layout

**Files:**
- Modify: `src/app/(auth)/login/page.tsx`
- Modify: `src/app/(auth)/login/LoginForm.tsx`

- [ ] **Step 1: Replace login page.tsx**

```tsx
// src/app/(auth)/login/page.tsx
import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex">
      {/* Left brand panel — hidden on mobile, visible md+ */}
      <div className="hidden md:flex md:w-2/5 bg-gradient-to-br from-brand-600 to-navy-600 flex-col items-center justify-center p-12 relative overflow-hidden">
        {/* Subtle diagonal pattern overlay */}
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage: "repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 0, transparent 50%)",
            backgroundSize: "20px 20px",
          }}
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-3xl bg-white/20 flex items-center justify-center mb-6">
            <span className="text-white font-bold text-3xl select-none">A</span>
          </div>
          <h1 className="display text-white tracking-tight">AUDITLY</h1>
          <p className="text-white/70 text-sm mt-2">Academic Audit Platform</p>
          <div className="mt-12 pt-12 border-t border-white/20 w-full">
            <p className="text-white/50 text-xs">
              Polytechnic University of the Philippines
            </p>
            <p className="text-white/40 text-xs mt-0.5">
              BSA Qualifying Exam Management System
            </p>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 bg-[--color-surface] flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          {/* Mobile brand (hidden on md+) */}
          <div className="text-center mb-8 md:hidden">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-600 text-white font-bold text-2xl mb-4 shadow-lg">
              A
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">AUDITLY</h1>
            <p className="text-sm text-slate-500 mt-1">Academic Audit Platform</p>
          </div>

          {/* Card */}
          <div className="bg-white rounded-2xl shadow-modal p-8">
            <h2 className="text-xl font-semibold text-navy-600 mb-6">Sign in to continue</h2>
            <Suspense
              fallback={
                <div className="space-y-4">
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                </div>
              }
            >
              <LoginForm />
            </Suspense>
          </div>

          <p className="text-center text-xs text-slate-400 mt-4">
            Demo:{" "}
            <span className="font-mono">faculty@auditly.local</span> /{" "}
            <span className="font-mono">password123</span>
          </p>
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Update LoginForm.tsx — use FormField, brand tokens**

```tsx
// src/app/(auth)/login/LoginForm.tsx
"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { FormField } from "@/components/ui/FormField";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState<string | null>(null);
  const [pending, setPending]   = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Invalid email or password");
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label="Email" htmlFor="email" required error={error ? " " : undefined}>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          placeholder="you@institution.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={!!error}
          required
        />
      </FormField>

      <FormField label="Password" htmlFor="password" required>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={!!error}
          required
        />
      </FormField>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5">
          <svg className="w-4 h-4 text-red-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10" strokeWidth="2" />
            <line x1="12" y1="8" x2="12" y2="12" strokeWidth="2" />
            <line x1="12" y1="16" x2="12.01" y2="16" strokeWidth="2" />
          </svg>
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      <Button type="submit" disabled={pending} className="w-full mt-2">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/app/\(auth\)/login/page.tsx src/app/\(auth\)/login/LoginForm.tsx
git commit -m "feat: redesign login page with two-panel layout, brand gradient, FormField"
```

---

## Task 2: Faculty — Classes list page

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/page.tsx` (read current file first to see structure)

- [ ] **Step 1: Read the current classes page**

Note: if this page doesn't exist at this path, check for an alternate path. The classes list may be inside the faculty page itself or at a different route.

- [ ] **Step 2: Upgrade to card grid layout**

Replace the classes list rendering with:

```tsx
// Pattern to apply inside the classes page return block:
// Header
<div className="flex items-start justify-between gap-4 flex-wrap mb-6">
  <div>
    <h1 className="page-title">My Classes</h1>
    <p className="body-text mt-1">{classes.length} class{classes.length !== 1 ? "es" : ""} this semester</p>
  </div>
  {/* New Class button */}
  <Button onClick={() => setModalOpen(true)}>New Class</Button>
</div>

// Classes grid
{classes.length === 0 ? (
  <EmptyState
    icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
    title="No classes yet"
    message="Create your first class to get started."
    action={<Button onClick={() => setModalOpen(true)}>New Class</Button>}
  />
) : (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
    {classes.map((cls) => (
      <Link key={cls.id} href={`/faculty/classes/${cls.id}`}>
        <Card hoverable className="h-full">
          <CardBody>
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className="mono-label text-slate-400">{cls.code}</span>
              <Badge variant="info" dot>{cls.academicYear?.label ?? "—"}</Badge>
            </div>
            <p className="font-semibold text-slate-900 mb-1">{cls.name ?? cls.code}</p>
            <div className="flex items-center gap-3 text-xs text-slate-400 mt-3">
              <span>{cls._count?.enrollments ?? 0} students</span>
              <span>·</span>
              <span>{cls._count?.exams ?? 0} exams</span>
            </div>
          </CardBody>
          <CardFooter>
            <span className="text-xs font-medium text-brand-600">View class →</span>
          </CardFooter>
        </Card>
      </Link>
    ))}
  </div>
)}
```

Add required imports: `Card, CardBody, CardFooter, Badge, Button, EmptyState, Link`.

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/
git commit -m "feat: upgrade Classes list page with hoverable card grid and EmptyState"
```

---

## Task 3: Faculty — Class detail page

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/[classId]/page.tsx`

- [ ] **Step 1: Read the current class detail page**

Note the structure — it likely shows enrolled students and exams for the class.

- [ ] **Step 2: Apply upgrades**

Apply these patterns:

```tsx
// Breadcrumb pattern
<nav className="flex items-center gap-2 text-sm mb-6" aria-label="Breadcrumb">
  <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
  <span className="text-slate-300">/</span>
  <span className="text-slate-700 font-medium">{cls.code}</span>
</nav>

// Page header
<div className="flex items-start justify-between gap-4 flex-wrap mb-6">
  <div>
    <h1 className="page-title">{cls.code}</h1>
    <p className="body-text mt-1">
      {cls._count.enrollments} students · {cls._count.exams} exams
      {cls.academicYear ? ` · ${cls.academicYear.label}` : ""}
    </p>
  </div>
  <div className="flex gap-2">
    <Button variant="secondary" onClick={() => setAddStudentOpen(true)}>Add Students</Button>
    <Link href={`/faculty/classes/${cls.id}/new-exam`}><Button>New Exam</Button></Link>
  </div>
</div>

// Exams card — uses upgraded table or list
<Card className="mb-4">
  <CardHeader>
    <h2 className="card-title">Exams</h2>
    <Badge variant="info">{exams.length}</Badge>
  </CardHeader>
  <CardBody className="p-0">
    {exams.length === 0 ? (
      <div className="p-5">
        <EmptyState
          icon={...}
          title="No exams yet"
          message="Create the first exam for this class."
          action={<Link href={`/faculty/classes/${cls.id}/new-exam`}><Button size="sm">New Exam</Button></Link>}
        />
      </div>
    ) : (
      <Table density="comfortable">
        <THead><TR><TH>Title</TH><TH>Status</TH><TH>Questions</TH><TH>Actions</TH></TR></THead>
        <TBody>
          {exams.map(ex => (
            <TR key={ex.id}>
              <TD><Link href={`/faculty/exams/${ex.id}`} className="font-medium text-slate-900 hover:text-brand-700 transition-colors">{ex.title}</Link></TD>
              <TD><Badge variant={ex.status === "PUBLISHED" ? "published" : ex.status === "CLOSED" ? "closed" : "draft"} dot>{ex.status}</Badge></TD>
              <TD><span className="tabular-nums">{ex._count.questions}</span></TD>
              <TD><Link href={`/faculty/exams/${ex.id}`} className="text-xs text-brand-600 hover:text-brand-700 font-medium opacity-0 group-hover:opacity-100 transition-opacity">View →</Link></TD>
            </TR>
          ))}
        </TBody>
      </Table>
    )}
  </CardBody>
</Card>

// Students card — compact table
<Card>
  <CardHeader>
    <h2 className="card-title">Enrolled Students</h2>
    <Badge variant="info">{students.length}</Badge>
  </CardHeader>
  <CardBody className="p-0">
    {students.length === 0 ? (
      <div className="p-5">
        <EmptyState icon={...} title="No students enrolled" message="Add students to this class." action={<Button size="sm" onClick={() => setAddStudentOpen(true)}>Add Students</Button>} />
      </div>
    ) : (
      <Table density="compact">
        <THead><TR><TH>Student #</TH><TH>Name</TH><TH></TH></TR></THead>
        <TBody>
          {students.map(s => (
            <TR key={s.id}>
              <TD><span className="mono-label text-slate-400">{s.studentNumber}</span></TD>
              <TD><span className="font-medium text-slate-800">{s.lastName}, {s.firstName}</span></TD>
              <TD>
                <button className="opacity-0 group-hover:opacity-100 text-xs text-red-500 hover:text-red-700 transition-all" onClick={() => removeStudent(s.id)}>
                  Remove
                </button>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    )}
  </CardBody>
</Card>
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/\[classId\]/
git commit -m "feat: upgrade Class detail page with breadcrumb, two-section layout, compact table"
```

---

## Task 4: Faculty — New Exam form

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/[classId]/new-exam/NewExamForm.tsx`
- Modify: `src/app/(faculty)/faculty/classes/[classId]/new-exam/page.tsx`

- [ ] **Step 1: Upgrade NewExamForm.tsx — replace raw inputs with FormField**

Read the current file. Replace each `<div><Label /><Input /></div>` pattern with `<FormField label="..." htmlFor="..."><Input ... /></FormField>`.

Replace submit button: `<Button type="submit" disabled={pending} className="w-full">{pending ? "Creating…" : "Create Exam"}</Button>`

- [ ] **Step 2: Upgrade the page.tsx wrapper**

```tsx
// Wrap the form in a centered card:
<div className="max-w-2xl">
  <nav className="flex items-center gap-2 text-sm mb-6">
    <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600">Classes</Link>
    <span className="text-slate-300">/</span>
    <Link href={`/faculty/classes/${classId}`} className="text-slate-400 hover:text-slate-600">{classCode}</Link>
    <span className="text-slate-300">/</span>
    <span className="text-slate-700 font-medium">New Exam</span>
  </nav>
  <Card>
    <CardHeader><h1 className="text-base font-semibold text-slate-900">Create New Exam</h1></CardHeader>
    <CardBody><NewExamForm classId={classId} /></CardBody>
  </Card>
</div>
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/\[classId\]/new-exam/
git commit -m "feat: upgrade New Exam form with FormField, card wrapper, breadcrumb"
```

---

## Task 5: Faculty — Questions Editor

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

- [ ] **Step 1: Read QuestionsEditor.tsx**

Note the current question list structure and add/edit form implementation.

- [ ] **Step 2: Apply token and component upgrades**

- Replace all `indigo` classes with `brand` equivalents
- Wrap the question list in upgraded `<Table density="comfortable">`
- Each question row: `<TR>` with `group` class for hover-reveal actions
- Destructive delete button: `className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 text-xs transition-all"`
- Empty state: `<EmptyState icon={...} title="No questions yet" message="Add your first question." action={<Button size="sm">Add Question</Button>} />`
- Add/edit form fields: wrap in `<FormField>` components
- Primary save button: `<Button>Save</Button>`
- Cancel: `<Button variant="ghost">Cancel</Button>`

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/exams/\[examId\]/questions/
git commit -m "feat: upgrade Questions Editor with brand tokens, FormField, hover-reveal delete"
```

---

## Task 6: Faculty — Exam Results page

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

- [ ] **Step 1: Upgrade stat cards row to StatCard components**

Replace the 4 inline `<div className="rounded-xl bg-white shadow-card p-5">` blocks with `<StatCard>` components:

```tsx
<div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
  {/* StatCard for each: Submitted, Pass Rate (hero), Class Average, Pending */}
  <StatCard
    hero
    icon={<svg .../>}
    metric={total ? `${Math.round((passed/total)*100)}%` : "—"}
    label="Pass Rate"
    context={`${passed} of ${total} students`}
  />
  <StatCard icon={<svg .../>} metric={total.toString()} label="Submitted" context={`of ${enrollmentCount} enrolled`} iconColor="navy" />
  <StatCard icon={<svg .../>} metric={total ? `${avg.toFixed(1)}%` : "—"} label="Class Average" context={`passing at ${exam.passingPercent}%`} iconColor={avg >= exam.passingPercent ? "success" : "brand"} />
  <StatCard icon={<svg .../>} metric={pendingStudents.length.toString()} label="Pending" context="not yet submitted" iconColor={pendingStudents.length > 0 ? "warning" : "neutral"} />
</div>
```

- [ ] **Step 2: Upgrade distribution chart colors**

In the distribution chart section, replace:
- `bg-indigo-500` → `bg-brand-600` (passing bars)
- Keep `bg-slate-300` for failing bars

- [ ] **Step 3: Upgrade topic breakdown bars**

Replace inline `<div className="h-1.5 bg-slate-100 ...">` progress bars with `<AnimatedBar>`:

```tsx
import { AnimatedBar } from "@/components/AnimatedBar";

<AnimatedBar
  percent={rate}
  colorClass={rate >= 75 ? "bg-emerald-500" : rate >= 50 ? "bg-amber-400" : "bg-red-400"}
  height="h-1.5"
  delay={200 + index * 60}
/>
```

- [ ] **Step 4: Verify build**

```bash
npm run build
```

- [ ] **Step 5: Commit**

```bash
git add src/app/\(faculty\)/faculty/exams/\[examId\]/results/page.tsx
git commit -m "feat: upgrade Exam Results page with StatCards, animated topic bars, brand chart colors"
```

---

## Task 7: Faculty — Attempt Review page

**Files:**
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx`
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx`

- [ ] **Step 1: Upgrade page.tsx — score hero header**

```tsx
// Page header pattern
<div className="flex items-start justify-between gap-4 flex-wrap mb-6">
  <div>
    <nav className="flex items-center gap-2 text-sm mb-2">
      <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600">Classes</Link>
      <span className="text-slate-300">/</span>
      {/* collapse if path would exceed 4 levels */}
      <span className="text-slate-300">…</span>
      <span className="text-slate-300">/</span>
      <span className="text-slate-700 font-medium">{student.lastName}, {student.firstName}</span>
    </nav>
    <h1 className="page-title">{student.lastName}, {student.firstName}</h1>
    <p className="body-text mt-1">{exam.title} · {exam.class.code}</p>
  </div>
  <div className="flex items-center gap-3">
    <span className="metric-hero tabular-nums text-slate-900">{attempt.percent?.toFixed(1)}%</span>
    <Badge variant={attempt.passed ? "gold" : "danger"} dot>
      {attempt.passed ? "PASSED" : "FAILED"}
    </Badge>
  </div>
</div>
```

- [ ] **Step 2: Upgrade AnswerGrid.tsx — brand tokens**

Replace all `indigo` color classes:
- Correct answer bubble: `bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200`
- Incorrect answer bubble: `bg-red-100 text-red-700 ring-1 ring-red-200`
- Blank bubble: `bg-slate-100 text-slate-400`

- [ ] **Step 3: Upgrade FeedbackForm.tsx — FormField**

Read the current file. Replace raw `<Label/><textarea>` with:

```tsx
<FormField label="Feedback" htmlFor="feedback">
  <textarea
    id="feedback"
    className="w-full rounded-lg border border-slate-200 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-100 focus:border-brand-400 px-3 py-2 text-sm transition-colors min-h-[80px] resize-y"
    value={feedback}
    onChange={(e) => setFeedback(e.target.value)}
    placeholder="Add feedback for the student…"
  />
</FormField>
```

Save button: `<Button className="w-full">Save Feedback</Button>` in `<CardFooter>`.

Success state: `<p className="flex items-center gap-1.5 text-sm text-emerald-600"><CheckIcon />Feedback saved</p>`

- [ ] **Step 4: Verify build**

```bash
npm run build
```

- [ ] **Step 5: Commit**

```bash
git add src/app/\(faculty\)/faculty/attempts/\[attemptId\]/
git commit -m "feat: upgrade Attempt Review with score hero, brand answer grid, FormField feedback"
```

---

## Task 8: Faculty — Notifications page

**Files:**
- Modify: `src/app/(faculty)/faculty/notifications/page.tsx`

- [ ] **Step 1: Apply notification list pattern**

```tsx
// src/app/(faculty)/faculty/notifications/page.tsx
// Keep data fetching unchanged. Replace return block:

return (
  <div className="space-y-6 max-w-2xl">
    <div className="flex items-center justify-between">
      <h1 className="page-title">Notifications</h1>
      {hasUnread && (
        <MarkAllReadButton /> {/* existing client component or inline action */}
      )}
    </div>

    {notifications.length === 0 ? (
      <Card>
        <CardBody>
          <EmptyState
            icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>}
            title="You're all caught up"
            message="No notifications to show."
          />
        </CardBody>
      </Card>
    ) : (
      <Card>
        <div className="divide-y divide-[--color-border-subtle]">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={clsx(
                "flex items-start gap-3 px-5 py-4 hover:bg-slate-50 transition-colors",
                !n.read && "bg-brand-50/30"
              )}
            >
              <span
                className={clsx(
                  "mt-1.5 w-2 h-2 rounded-full shrink-0 transition-colors duration-[--duration-base]",
                  n.read ? "bg-slate-200" : "bg-brand-600"
                )}
                aria-label={n.read ? "Read" : "Unread"}
              />
              <div className="flex-1 min-w-0">
                <p className={clsx("text-sm", n.read ? "text-slate-600 font-normal" : "text-slate-900 font-medium")}>
                  {n.title}
                </p>
                {n.message && <p className="body-text mt-0.5">{n.message}</p>}
              </div>
              <span className="caption-text shrink-0">{relativeTime(n.createdAt)}</span>
            </div>
          ))}
        </div>
      </Card>
    )}
  </div>
);
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/app/\(faculty\)/faculty/notifications/page.tsx
git commit -m "feat: upgrade Faculty Notifications with dot indicators, unread highlight, EmptyState"
```

---

## Task 9: Admin — Users page

**Files:**
- Modify: `src/app/(admin)/admin/users/page.tsx`
- Modify: `src/app/(admin)/admin/users/FacultyList.tsx`
- Modify: `src/app/(admin)/admin/users/StudentList.tsx`

- [ ] **Step 1: Upgrade page.tsx — tab navigation**

```tsx
// Tab navigation pattern
<div className="flex gap-0 border-b border-slate-200 mb-6">
  {(["Faculty", "Students"] as const).map((tab) => (
    <button
      key={tab}
      onClick={() => setActiveTab(tab)}
      className={clsx(
        "px-4 py-3 text-sm font-medium transition-colors border-b-2 -mb-px",
        activeTab === tab
          ? "border-brand-600 text-brand-700"
          : "border-transparent text-slate-500 hover:text-slate-800"
      )}
    >
      {tab}
    </button>
  ))}
</div>
```

- [ ] **Step 2: Upgrade FacultyList.tsx — compact table, brand tokens**

```tsx
// Replace indigo with brand. Apply Table density="compact".
// Columns: Name | Email | Classes | Exams | Actions
// Actions: Edit (ghost) visible always. Deactivate (ghost, hover:text-red-600) visible on hover.
// Row: className="group" on TR to enable group-hover on action buttons

<Table density="compact">
  <THead>
    <TR>
      <TH>Name</TH><TH>Email</TH><TH>Classes</TH><TH>Exams</TH><TH></TH>
    </TR>
  </THead>
  <TBody>
    {faculty.map((f) => (
      <TR key={f.id} className="group">
        <TD><span className="font-medium">{f.lastName}, {f.firstName}</span></TD>
        <TD><span className="text-slate-500">{f.email}</span></TD>
        <TD><Badge variant="info">{f._count.classes}</Badge></TD>
        <TD><span className="tabular-nums text-slate-600">{f._count.exams}</span></TD>
        <TD>
          <div className="flex items-center gap-2 justify-end">
            <Button size="xs" variant="ghost" onClick={() => openEdit(f)}>Edit</Button>
            <Button size="xs" variant="ghost" className="opacity-0 group-hover:opacity-100 hover:text-red-600 hover:bg-red-50 transition-all" onClick={() => deactivate(f.id)}>
              Deactivate
            </Button>
          </div>
        </TD>
      </TR>
    ))}
  </TBody>
</Table>
```

- [ ] **Step 3: Upgrade StudentList.tsx — compact table, search bar**

```tsx
// Add search input above table using upgraded Input:
<div className="mb-3">
  <Input
    type="search"
    placeholder="Search by name or student #…"
    value={query}
    onChange={(e) => setQuery(e.target.value)}
    leftIcon={<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" strokeWidth="1.8" /><line x1="21" y1="21" x2="16.65" y2="16.65" strokeWidth="1.8" strokeLinecap="round" /></svg>}
  />
</div>

// Table with density="compact", same group-hover pattern for destructive actions
```

- [ ] **Step 4: Verify build**

```bash
npm run build
```

- [ ] **Step 5: Commit**

```bash
git add src/app/\(admin\)/admin/users/
git commit -m "feat: upgrade Admin Users page with tab nav, compact tables, search bar, hover-reveal actions"
```

---

## Task 10: Admin — Academic Years page

**Files:**
- Modify: `src/app/(admin)/admin/academic-years/page.tsx`

- [ ] **Step 1: Upgrade academic years list**

```tsx
return (
  <div className="space-y-6 max-w-2xl">
    <div className="flex items-center justify-between">
      <h1 className="page-title">Academic Years</h1>
      <CreateAcademicYearModal />
    </div>

    {years.length === 0 ? (
      <EmptyState
        icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" strokeWidth="1.5" /><line x1="16" y1="2" x2="16" y2="6" strokeWidth="1.5" strokeLinecap="round" /><line x1="8" y1="2" x2="8" y2="6" strokeWidth="1.5" strokeLinecap="round" /><line x1="3" y1="10" x2="21" y2="10" strokeWidth="1.5" /></svg>}
        title="No academic years yet"
        message="Create the first academic year to get started."
        action={<CreateAcademicYearModal trigger={<Button>Create First Year</Button>} />}
      />
    ) : (
      <Card>
        <div className="divide-y divide-[--color-border-subtle]">
          {years.map((year) => (
            <div
              key={year.id}
              className={clsx(
                "flex items-center justify-between px-5 py-4",
                year.isActive && "bg-brand-50/40 border-l-4 border-l-brand-300"
              )}
            >
              <div>
                <p className="font-semibold text-slate-900">{year.label}</p>
                <p className="caption-text mt-0.5">
                  Created {new Date(year.createdAt).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {year.isActive ? (
                  <Badge variant="success" dot>Active</Badge>
                ) : (
                  <ActivateYearButton yearId={year.id} /> /* existing component */
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    )}
  </div>
);
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/app/\(admin\)/admin/academic-years/
git commit -m "feat: upgrade Academic Years page with card list, active year accent, EmptyState"
```

---

## Task 11: Student — My Exams page

**Files:**
- Modify: `src/app/(student)/student/exams/page.tsx`

- [ ] **Step 1: Upgrade exams list with filter toggles and card list**

```tsx
// src/app/(student)/student/exams/page.tsx — client component section
// (wrap in "use client" if filter state is needed, or pass filter as search param)

// Filter toggle row
<div className="flex gap-2 mb-4">
  {(["All", "Passed", "Failed"] as const).map((f) => (
    <button
      key={f}
      onClick={() => setFilter(f)}
      className={clsx(
        "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
        filter === f
          ? "bg-brand-100 text-brand-700"
          : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
      )}
    >
      {f}
    </button>
  ))}
</div>

// Stacked exam cards
{filtered.length === 0 ? (
  <EmptyState
    icon={<svg className="w-7 h-7" .../>}
    title="No exam results yet"
    message="Your results will appear here after faculty records your scores."
  />
) : (
  <div className="space-y-3">
    {filtered.map((attempt) => (
      <Card key={attempt.id} className={attempt.passed ? "border-l-4 border-l-emerald-300" : ""}>
        <CardBody>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">{attempt.exam.title}</p>
              <p className="mono-label text-slate-400 mt-0.5">
                {attempt.exam.class.code}
                {attempt.enteredAt
                  ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}`
                  : ""}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={clsx("text-2xl font-bold tabular-nums", (attempt.percent ?? 0) >= 75 ? "text-emerald-600" : "text-red-500")}>
                {attempt.percent?.toFixed(1)}%
              </span>
              <Badge variant={attempt.passed ? "success" : "danger"} dot>
                {attempt.passed ? "PASSED" : "FAILED"}
              </Badge>
            </div>
          </div>
        </CardBody>
        <CardFooter>
          <Link href={`/student/exams/${attempt.id}`} className="text-sm font-medium text-brand-600 hover:text-brand-700">
            View Result →
          </Link>
        </CardFooter>
      </Card>
    ))}
  </div>
)}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/app/\(student\)/student/exams/page.tsx
git commit -m "feat: upgrade Student Exams list with filter toggles, card layout, brand tokens"
```

---

## Task 12: Student — Exam Attempt Detail page

**Files:**
- Modify: `src/app/(student)/student/exams/[attemptId]/page.tsx`

- [ ] **Step 1: Upgrade with score hero and answer breakdown**

```tsx
// Score hero header
<div className="mb-6">
  <Link href="/student/exams" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 mb-4">
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" /></svg>
    Back to My Exams
  </Link>
  <h1 className="page-title">{attempt.exam.title}</h1>
  <p className="body-text mt-1">{attempt.exam.class.code} · {attempt.enteredAt ? new Date(attempt.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" }) : ""}</p>
  <div className="flex items-center gap-4 mt-4">
    <span className="text-5xl font-bold tabular-nums text-slate-900">{attempt.percent?.toFixed(1)}%</span>
    <Badge variant={attempt.passed ? "gold" : "danger"} dot className="text-sm px-3 py-1">
      {attempt.passed ? "PASSED" : "FAILED"}
    </Badge>
  </div>
</div>

// Answer breakdown
<Card>
  <CardHeader>
    <h2 className="card-title">Answer Breakdown</h2>
    <div className="flex gap-3 text-xs">
      <span className="text-emerald-600">{correct} correct</span>
      <span className="text-red-500">{incorrect} incorrect</span>
      <span className="text-slate-400">{blank} blank</span>
    </div>
  </CardHeader>
  <CardBody className="p-0">
    <Table density="comfortable">
      <THead><TR><TH>#</TH><TH>Your Answer</TH><TH>Correct</TH><TH>Result</TH></TR></THead>
      <TBody>
        {attempt.answers.map((ans, i) => (
          <TR key={ans.id} className={ans.isCorrect ? "bg-emerald-50/40" : ans.studentAnswer ? "bg-red-50/40" : ""}>
            <TD><span className="mono-label text-slate-400">{i + 1}</span></TD>
            <TD><span className="font-mono font-semibold">{ans.studentAnswer ?? "—"}</span></TD>
            <TD><span className="font-mono font-semibold text-emerald-700">{ans.question.correctChoice}</span></TD>
            <TD>
              {ans.isCorrect
                ? <span className="text-emerald-600 font-semibold text-xs">✓</span>
                : ans.studentAnswer
                  ? <span className="text-red-500 font-semibold text-xs">✗</span>
                  : <span className="text-slate-400 text-xs">—</span>
              }
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  </CardBody>
</Card>
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/app/\(student\)/student/exams/\[attemptId\]/page.tsx
git commit -m "feat: upgrade Student Attempt Detail with score hero, gold pass badge, branded answer table"
```

---

## Task 13: Student — Notifications page

**Files:**
- Modify: `src/app/(student)/student/notifications/page.tsx`

- [ ] **Step 1: Apply the same notification list pattern as Faculty Notifications (Task 8)**

The pattern is identical — copy the notification list structure from Task 8 and apply it here. The only difference is the data source (student notifications vs faculty notifications).

```tsx
// Identical to Faculty Notifications pattern from Task 8.
// Replace relativeTime import if needed; the function is already defined in the file.
// Apply same: brand dot, bg-brand-50/30 for unread, EmptyState for empty.
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/app/\(student\)/student/notifications/page.tsx
git commit -m "feat: upgrade Student Notifications with brand dot indicators, unread highlight"
```

---

## Task 14: Account — Profile + Change Password pages

**Files:**
- Modify: `src/app/(account)/account/profile/page.tsx`
- Modify: `src/app/(account)/account/change-password/ChangePasswordForm.tsx`
- Modify: `src/app/(account)/account/change-password/page.tsx`

- [ ] **Step 1: Upgrade profile page**

```tsx
// src/app/(account)/account/profile/page.tsx — return block
return (
  <div className="max-w-2xl space-y-6">
    <h1 className="page-title">Account</h1>

    {/* Avatar block */}
    <Card>
      <CardBody>
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-2xl bg-navy-600 text-white text-2xl font-semibold flex items-center justify-center select-none shrink-0">
            {initials}
          </div>
          <div>
            <p className="text-xl font-semibold text-slate-900">{user.firstName} {user.lastName}</p>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-brand-600 bg-brand-50 rounded-full px-2.5 py-0.5 inline-block mt-1">
              {roleLabel} Portal
            </span>
          </div>
        </div>
      </CardBody>
    </Card>

    {/* Account information */}
    <Card>
      <CardHeader><h2 className="card-title">Account Information</h2></CardHeader>
      <CardBody className="space-y-4">
        {[
          { label: "Email", value: user.email },
          { label: "Role", value: roleLabel },
          ...(user.studentNumber ? [{ label: "Student Number", value: user.studentNumber }] : []),
        ].map(({ label, value }) => (
          <div key={label}>
            <p className="caption-text mb-0.5">{label}</p>
            <p className="text-sm font-medium text-slate-800">{value}</p>
          </div>
        ))}
      </CardBody>
      <CardFooter>
        <Link href="/account/change-password" className="text-sm font-medium text-brand-600 hover:text-brand-700">
          Change Password →
        </Link>
      </CardFooter>
    </Card>
  </div>
);
```

- [ ] **Step 2: Upgrade ChangePasswordForm.tsx — FormField**

Read the current file. Replace all raw input/label pairs with `<FormField>` components. Replace submit button with `<Button className="w-full">`.

Add success state:
```tsx
{saved && (
  <p className="flex items-center gap-1.5 text-sm text-emerald-600">
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    Password updated successfully
  </p>
)}
```

- [ ] **Step 3: Upgrade change-password page.tsx wrapper**

```tsx
return (
  <div className="max-w-md">
    <nav className="flex items-center gap-2 text-sm mb-6">
      <Link href="/account/profile" className="text-slate-400 hover:text-slate-600">Account</Link>
      <span className="text-slate-300">/</span>
      <span className="text-slate-700 font-medium">Change Password</span>
    </nav>
    <Card>
      <CardHeader><h1 className="text-base font-semibold text-slate-900">Change Password</h1></CardHeader>
      <CardBody><ChangePasswordForm /></CardBody>
    </Card>
  </div>
);
```

- [ ] **Step 4: Verify build**

```bash
npm run build
```

- [ ] **Step 5: Commit**

```bash
git add src/app/\(account\)/account/
git commit -m "feat: upgrade Account pages with avatar block, info card, FormField password form"
```

---

## Task 15: Final token sweep + lint pass

**Files:**
- All `src/**/*.tsx` — grep for remaining `indigo` references

- [ ] **Step 1: Find remaining indigo references**

```bash
grep -r "indigo" src/ --include="*.tsx" --include="*.ts" -l
```

- [ ] **Step 2: For each file found, replace indigo tokens**

Common replacements:
- `indigo-600` → `brand-600`
- `indigo-700` → `brand-700`
- `indigo-500` → `brand-500`
- `indigo-50`  → `brand-50`
- `indigo-100` → `brand-100`
- `text-indigo-600` → `text-brand-600`
- `bg-indigo-600`   → `bg-brand-600`
- `ring-indigo-500` → `ring-brand-500`
- `focus:ring-indigo` → `focus:ring-brand`

Exception: If any file explicitly uses indigo for a semantic reason different from the brand (e.g., a third-party embed), leave it and add a comment.

- [ ] **Step 3: Run lint**

```bash
npm run lint
```

Fix any reported issues.

- [ ] **Step 4: Run full build**

```bash
npm run build
```

Expected: Clean build, zero type errors.

- [ ] **Step 5: Run tests**

```bash
npm run test
```

Expected: All tests pass.

- [ ] **Step 6: Final commit**

```bash
git add -A
git commit -m "chore: final indigo → brand token sweep across all remaining pages"
```

---

## Phase 3 Complete ✓

- ✅ Login — two-panel gradient layout
- ✅ All Faculty pages — classes, exams, questions, OMR, results, attempts, notifications
- ✅ All Admin pages — users (tabs + compact tables), academic years
- ✅ All Student pages — exams list, attempt detail, notifications
- ✅ Account pages — avatar block, info card, change password
- ✅ All indigo tokens replaced with brand/navy
- ✅ Clean build + lint + tests pass

---

## Full Project Complete ✓

All three phases delivered:

| Phase | Output |
|---|---|
| Phase 1 | Design system foundation — tokens, components, sidebar, AppShell |
| Phase 2 | Dashboards — all three upgraded to StatCard B+C pattern |
| Phase 3 | All remaining pages — consistent brand application end-to-end |

The Auditly platform is now a cohesive enterprise SaaS UI aligned with the approved design specification.
