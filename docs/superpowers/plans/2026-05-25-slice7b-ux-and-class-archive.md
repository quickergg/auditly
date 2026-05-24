# Slice 7B: UX Improvements + Class Archive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three faculty workflow improvements — clickable exam rows and roster rows, a read-only lock badge on the Edit Questions card for published exams, and a full class archive workflow (archive/restore via `archivedAt` field with an Active/Archived tab on the classes page).

**Architecture:** The archive feature adds one nullable `DateTime?` field to the `Class` model, two new POST API routes following existing `[id]` conventions, and a URL query param tab (`?tab=archived`) on the server-rendered classes page. Clickable rows are pure client-side additions. The lock badge is a server component change only.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript 5, Tailwind CSS 3, Prisma 5 (SQLite)

---

## File Structure

| File | Role | Change |
|---|---|---|
| `prisma/schema.prisma` | Data model | Add `archivedAt DateTime?` to `Class` |
| `src/app/api/classes/[id]/archive/route.ts` | Archive API | New — POST sets `archivedAt = now()` |
| `src/app/api/classes/[id]/restore/route.ts` | Restore API | New — POST clears `archivedAt = null` |
| `src/app/(faculty)/faculty/classes/page.tsx` | Classes list | Tab strip + filtered query via `searchParams` |
| `src/app/(faculty)/faculty/classes/RestoreButton.tsx` | Restore action | New client component |
| `src/app/(faculty)/faculty/classes/[classId]/page.tsx` | Class detail | Add `ArchiveButton`, make exam rows clickable `<Link>` |
| `src/app/(faculty)/faculty/classes/[classId]/ArchiveButton.tsx` | Archive action | New client component |
| `src/app/(faculty)/faculty/exams/[examId]/page.tsx` | Exam detail | Published lock badge on Edit Questions card |
| `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx` | Roster | Clickable row to expand answer panel |

---

## Task 1: Schema Migration — Add archivedAt to Class

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add the field**

In `prisma/schema.prisma`, find the `model Class` block (currently ends at line 75). Add `archivedAt` after `createdAt`:

```prisma
model Class {
  id             String         @id @default(cuid())
  name           String
  code           String
  facultyId      String
  faculty        FacultyProfile @relation(fields: [facultyId], references: [id])
  academicYearId String
  academicYear   AcademicYear   @relation(fields: [academicYearId], references: [id])
  createdAt      DateTime       @default(now())
  archivedAt     DateTime?

  enrollments ClassEnrollment[]
  exams       Exam[]

  @@index([facultyId])
}
```

- [ ] **Step 2: Run the migration**

```bash
cd K:\Capstone-Project\auditly-project
npx prisma migrate dev --name add-class-archived-at
```

Expected output:
```
Applying migration `..._add_class_archived_at`
Your database is now in sync with your schema.
```

- [ ] **Step 3: Verify Prisma client regenerated**

```bash
npx prisma generate
```

Expected: `Generated Prisma Client` message. No errors.

- [ ] **Step 4: Verify TypeScript still passes**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat: add archivedAt field to Class model"
```

---

## Task 2: Archive + Restore API Routes

**Files:**
- Create: `src/app/api/classes/[id]/archive/route.ts`
- Create: `src/app/api/classes/[id]/restore/route.ts`

### Context

Existing class API routes live under `src/app/api/classes/[id]/` and use `params.id` (not `params.classId`). They use `requireRole(["FACULTY"])` from `@/lib/rbac` — follow the same pattern. Both routes also need `export const runtime = "nodejs"` (Prisma requires Node.js runtime).

- [ ] **Step 1: Create the archive route**

Create `src/app/api/classes/[id]/archive/route.ts`:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  await prisma.class.update({
    where: { id: params.id },
    data: { archivedAt: new Date() },
  });
  return NextResponse.json({});
}
```

- [ ] **Step 2: Create the restore route**

Create `src/app/api/classes/[id]/restore/route.ts`:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  await prisma.class.update({
    where: { id: params.id },
    data: { archivedAt: null },
  });
  return NextResponse.json({});
}
```

- [ ] **Step 3: Verify TypeScript passes**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/classes/
git commit -m "feat: archive and restore API routes for classes"
```

---

## Task 3: Classes Page — Tab Strip + Filtered Query + RestoreButton

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/page.tsx`
- Create: `src/app/(faculty)/faculty/classes/RestoreButton.tsx`

### Context

The classes page is currently a server component that takes no props. We need to:
1. Accept `searchParams` to read `?tab=archived`
2. Filter the Prisma query by `archivedAt` based on the tab
3. Add a tab strip above the grid
4. Render archived class cards differently (not a Link, has RestoreButton, muted)

`RestoreButton` is a separate `"use client"` file to keep the page server-rendered.

- [ ] **Step 1: Create RestoreButton.tsx**

Create `src/app/(faculty)/faculty/classes/RestoreButton.tsx`:

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export function RestoreButton({ classId }: { classId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function restore() {
    setPending(true);
    await fetch(`/api/classes/${classId}/restore`, { method: "POST" });
    setPending(false);
    router.refresh();
  }

  return (
    <Button size="sm" variant="ghost" onClick={restore} disabled={pending}>
      {pending ? "Restoring…" : "Restore"}
    </Button>
  );
}
```

- [ ] **Step 2: Rewrite classes/page.tsx**

Replace the entire file with:

```tsx
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/Badge";
import { NewClassModal } from "../NewClassModal";
import { RestoreButton } from "./RestoreButton";

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: { tab?: string };
}) {
  const user = (await getCurrentUser())!;
  const isArchived = searchParams.tab === "archived";

  const classes = await prisma.class.findMany({
    where: {
      facultyId: user.facultyId,
      archivedAt: isArchived ? { not: null } : null,
    },
    include: {
      academicYear: true,
      _count: { select: { enrollments: true, exams: true } },
    },
    orderBy: isArchived ? { archivedAt: "desc" } : { createdAt: "desc" },
  });
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });

  return (
    <div className="space-y-6">

      {/* ── Page header ─────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">My Classes</h1>
          <p className="body-text mt-1">Manage your classes, students, and examinations.</p>
        </div>
        {!isArchived && (
          <NewClassModal years={years.map((y) => ({ id: y.id, label: y.label }))} />
        )}
      </div>

      {/* ── Tab strip ───────────────────────────────────────── */}
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <Link
          href="/faculty/classes"
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            !isArchived
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Active
        </Link>
        <Link
          href="/faculty/classes?tab=archived"
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            isArchived
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Archived
        </Link>
      </div>

      {/* ── Class grid ──────────────────────────────────────── */}
      {classes.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 px-8 py-20 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50">
            <svg className="h-7 w-7 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-slate-700 mb-1">
            {isArchived ? "No archived classes" : "No classes yet"}
          </h3>
          <p className="text-sm text-slate-400 mb-4">
            {isArchived
              ? "Classes you archive will appear here."
              : "Create your first class to start managing students and exams."}
          </p>
          {!isArchived && (
            <NewClassModal years={years.map((y) => ({ id: y.id, label: y.label }))} />
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {isArchived
            ? classes.map((c) => (
                /* Archived card — not navigable */
                <div key={c.id} className="relative rounded-xl bg-white shadow-card p-6 opacity-75">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex-1 min-w-0">
                      <h2 className="font-semibold text-slate-900 text-base truncate">{c.name}</h2>
                      <p className="text-xs text-slate-400 mt-0.5 font-mono">{c.code}</p>
                    </div>
                    <Badge variant="default">Archived</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 text-sm text-slate-500">
                      <span>{c._count.enrollments} student{c._count.enrollments !== 1 ? "s" : ""}</span>
                      <span>{c._count.exams} exam{c._count.exams !== 1 ? "s" : ""}</span>
                    </div>
                    <RestoreButton classId={c.id} />
                  </div>
                </div>
              ))
            : classes.map((c) => (
                /* Active card — navigable */
                <Link key={c.id} href={`/faculty/classes/${c.id}`} className="group block">
                  <div className="relative rounded-xl bg-white shadow-card p-6 transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="flex-1 min-w-0">
                        <h2 className="font-semibold text-slate-900 text-base truncate group-hover:text-indigo-700 transition-colors">
                          {c.name}
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5 font-mono">{c.code}</p>
                      </div>
                      <Badge variant="purple">{c.academicYear.label}</Badge>
                    </div>
                    <div className="flex items-center gap-4 text-sm">
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                            d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        <span>{c._count.enrollments} student{c._count.enrollments !== 1 ? "s" : ""}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                        <span>{c._count.exams} exam{c._count.exams !== 1 ? "s" : ""}</span>
                      </div>
                    </div>
                    <div className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-200 group-hover:text-indigo-400 transition-colors">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                </Link>
              ))}
        </div>
      )}

    </div>
  );
}
```

- [ ] **Step 3: Verify TypeScript passes**

```bash
npx tsc --noEmit
```

Expected: no errors. Common issue: `searchParams.tab` may need `Promise<{ tab?: string }>` in newer Next.js — if TypeScript complains about `searchParams`, wrap the component params as `{ searchParams }: { searchParams: Promise<{ tab?: string }> }` and `await` it, or check how other pages in the project type `searchParams`.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/page.tsx
git add src/app/\(faculty\)/faculty/classes/RestoreButton.tsx
git commit -m "feat: classes page Active/Archived tabs with RestoreButton"
```

---

## Task 4: Class Detail Page — ArchiveButton + Clickable Exam Rows

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/[classId]/page.tsx`
- Create: `src/app/(faculty)/faculty/classes/[classId]/ArchiveButton.tsx`

### Context

The class detail page needs two changes:
1. An `ArchiveButton` below the page title (confirm → call archive API → redirect to `/faculty/classes`)
2. Exam list items changed from title-only links to full-row `<Link>` elements

`ArchiveButton` is a separate client component. The page itself stays a server component.

- [ ] **Step 1: Create ArchiveButton.tsx**

Create `src/app/(faculty)/faculty/classes/[classId]/ArchiveButton.tsx`:

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ArchiveButton({ classId }: { classId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  async function archive() {
    setPending(true);
    await fetch(`/api/classes/${classId}/archive`, { method: "POST" });
    router.push("/faculty/classes");
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-600">
          Archive this class? It will be hidden from your active list.
        </span>
        <button
          onClick={archive}
          disabled={pending}
          className="text-xs font-medium text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
        >
          {pending ? "Archiving…" : "Confirm"}
        </button>
        <button
          onClick={() => setConfirming(false)}
          className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={() => setConfirming(true)}
      className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
    >
      Archive class
    </button>
  );
}
```

- [ ] **Step 2: Update classes/[classId]/page.tsx**

Two changes in this file:

**Change A — import ArchiveButton and update the title block.**

Add the import at the top:
```tsx
import { ArchiveButton } from "./ArchiveButton";
```

Replace the current title block:
```tsx
      {/* BEFORE */}
      <div>
        <h1 className="page-title">{klass.name}</h1>
        <p className="body-text mt-1">{klass.code} · {klass.academicYear.label}</p>
      </div>
```

With:
```tsx
      {/* AFTER */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="page-title">{klass.name}</h1>
          <p className="body-text mt-1">{klass.code} · {klass.academicYear.label}</p>
        </div>
        <ArchiveButton classId={klass.id} />
      </div>
```

**Change B — make exam list rows full-row links.**

The exams card currently renders:
```tsx
              {klass.exams.map((ex) => {
                const qCount = ex._count.questions;
                const scoredCount = ex._count.attempts;
                const enrolledCount = klass.enrollments.length;
                const qComplete = qCount >= ex.totalItems;
                return (
                  <li key={ex.id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href={`/faculty/exams/${ex.id}`} className="font-medium hover:underline">
                          {ex.title}
                        </Link>
                        <Badge variant={statusVariant[ex.status as ExamStatus]}>
                          {ex.status}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{ex.totalItems} items · pass {ex.passingPercent}%</span>
                        <span className={qComplete ? "text-green-700" : "text-amber-600"}>
                          {qCount}/{ex.totalItems} questions
                        </span>
                        {enrolledCount > 0 && (
                          <span className="text-slate-400">{scoredCount}/{enrolledCount} scored</span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
```

Replace with:
```tsx
              {klass.exams.map((ex) => {
                const qCount = ex._count.questions;
                const scoredCount = ex._count.attempts;
                const enrolledCount = klass.enrollments.length;
                const qComplete = qCount >= ex.totalItems;
                return (
                  <li key={ex.id}>
                    <Link
                      href={`/faculty/exams/${ex.id}`}
                      className="flex items-center justify-between gap-3 flex-wrap py-3 px-1 -mx-1 rounded-lg hover:bg-slate-50 transition-colors group"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium group-hover:text-indigo-700 transition-colors">
                            {ex.title}
                          </span>
                          <Badge variant={statusVariant[ex.status as ExamStatus]}>
                            {ex.status}
                          </Badge>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>{ex.totalItems} items · pass {ex.passingPercent}%</span>
                          <span className={qComplete ? "text-green-700" : "text-amber-600"}>
                            {qCount}/{ex.totalItems} questions
                          </span>
                          {enrolledCount > 0 && (
                            <span className="text-slate-400">{scoredCount}/{enrolledCount} scored</span>
                          )}
                        </div>
                      </div>
                      <svg
                        className="w-4 h-4 text-slate-300 group-hover:text-indigo-400 transition-colors shrink-0"
                        fill="none" stroke="currentColor" viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  </li>
                );
              })}
```

- [ ] **Step 3: Verify TypeScript passes**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/\[classId\]/page.tsx
git add src/app/\(faculty\)/faculty/classes/\[classId\]/ArchiveButton.tsx
git commit -m "feat: class detail ArchiveButton and clickable exam rows"
```

---

## Task 5: Exam Page — Published Lock Badge

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/page.tsx`

### Context

The "Edit Questions" action card currently shows a `Complete` / `X missing` badge in all statuses. When `PUBLISHED` or `CLOSED`, replace that badge with `🔒 Read-only` and simplify the subtitle from `X/Y entered` to `X questions`. The card stays navigable — the questions editor already enforces read-only mode.

- [ ] **Step 1: Update the Edit Questions card in exams/[examId]/page.tsx**

Find the Questions action card block. It currently has:
```tsx
        {/* Questions */}
        <Link
          href={`/faculty/exams/${exam.id}/questions`}
          className="group rounded-xl bg-white shadow-card p-6 hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            <Badge variant={questionCount === exam.totalItems ? "success" : "warning"}>
              {questionCount === exam.totalItems ? "Complete" : `${exam.totalItems - questionCount} missing`}
            </Badge>
          </div>
          <p className="font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">Edit Questions</p>
          <p className="text-sm text-slate-400 mt-1">{questionCount}/{exam.totalItems} entered</p>
        </Link>
```

Replace with:
```tsx
        {/* Questions */}
        <Link
          href={`/faculty/exams/${exam.id}/questions`}
          className="group rounded-xl bg-white shadow-card p-6 hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            {exam.status === "DRAFT" ? (
              <Badge variant={questionCount === exam.totalItems ? "success" : "warning"}>
                {questionCount === exam.totalItems ? "Complete" : `${exam.totalItems - questionCount} missing`}
              </Badge>
            ) : (
              <Badge variant="default">🔒 Read-only</Badge>
            )}
          </div>
          <p className="font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">Edit Questions</p>
          <p className="text-sm text-slate-400 mt-1">
            {exam.status === "DRAFT"
              ? `${questionCount}/${exam.totalItems} entered`
              : `${questionCount} questions`}
          </p>
        </Link>
```

- [ ] **Step 2: Verify TypeScript passes**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(faculty\)/faculty/exams/\[examId\]/page.tsx
git commit -m "feat: published lock badge on Edit Questions card"
```

---

## Task 6: Roster Table — Clickable Rows

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`

### Context

The roster row header `<div>` currently has no `onClick`. The "Encode answers" / "Review" / "Continue" button is the only way to expand a row. Make the entire row clickable when `canEncode || scored`. Rows where `!canEncode && !r.attempt` (exam not yet published, student hasn't started) remain non-clickable.

- [ ] **Step 1: Update the row header div in RosterTable.tsx**

Find the row header `<div>` (around line 162):
```tsx
                <div
                  className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                    isExpanded
                      ? "bg-blue-50"
                      : "bg-white hover:bg-slate-50"
                  }`}
                >
```

Replace with:
```tsx
                <div
                  className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                    canEncode || scored ? "cursor-pointer" : ""
                  } ${
                    isExpanded
                      ? "bg-blue-50"
                      : canEncode || scored
                      ? "bg-white hover:bg-slate-50"
                      : "bg-white"
                  }`}
                  onClick={() => {
                    if (canEncode || scored) {
                      setExpandedId(isExpanded ? null : r.studentId);
                    }
                  }}
                >
```

No other changes. The existing action buttons inside the row still work and do the same thing as clicking the row.

- [ ] **Step 2: Verify TypeScript passes**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(faculty\)/faculty/exams/\[examId\]/roster/RosterTable.tsx
git commit -m "feat: clickable roster rows to expand answer panel"
```

---

## Task 7: Build Verification

**Files:** None changed.

- [ ] **Step 1: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 2: Production build**

```bash
npx next build
```

Expected: build completes successfully, 29+ static pages. Common issue: if the classes page `searchParams` typing is wrong, Next.js may warn at build time — check and fix if needed.

- [ ] **Step 3: Smoke check (dev server)**

```bash
npx next dev
```

Verify:
- `/faculty/classes` shows Active tab selected; class cards are clickable links
- `/faculty/classes?tab=archived` shows Archived tab; archived class cards have "Restore" button (not a link)
- Class detail page has "Archive class" in top-right; clicking shows confirm inline; confirming redirects to `/faculty/classes`
- After archiving, class disappears from Active tab, appears in Archived tab
- Restore moves class back to Active tab
- Exam list rows in class detail are fully clickable (chevron appears on hover)
- Exam detail page: PUBLISHED/CLOSED exam shows `🔒 Read-only` badge on Edit Questions card
- Roster rows: clicking anywhere on a row (when encoded or in progress) expands the panel

- [ ] **Step 4: No-op commit if no fixes needed**

If smoke checks passed without any code fixes, no commit required. If fixes were needed:
```bash
git add -p
git commit -m "fix: Slice 7B smoke check corrections"
```

---

## Success Criteria

1. `tsc --noEmit` passes with no errors
2. `next build` completes successfully
3. Clicking anywhere on an exam row in class detail navigates to `/faculty/exams/[examId]`
4. Clicking anywhere on a roster row (when exam is published/closed or student is scored) expands the answer panel
5. Edit Questions card shows `🔒 Read-only` badge for PUBLISHED and CLOSED exams
6. Archiving a class hides it from the Active tab and redirects to `/faculty/classes`
7. Archived tab shows archived classes with Restore button (no navigation link)
8. Restoring a class moves it back to the Active tab
9. Archived class cards are not navigable (no `<Link>` wrapper)
