# Slice 7B: UX Improvements + Class Archive — Design Spec

**Date:** 2026-05-25
**Status:** Approved

---

## Goal

Three targeted improvements to faculty workflow quality:
1. **Clickable rows/cards** — exam list rows in class detail + roster rows in exam roster
2. **Published lock badge** — visual read-only indicator on the Edit Questions card for PUBLISHED/CLOSED exams
3. **Class archive** — `archivedAt` field, archive/restore API, Active/Archived tab on classes page

---

## Constraints

- No new pages (archive uses URL query param tab on existing classes page)
- `archivedAt` is the only schema change — one nullable `DateTime?` field
- Archived classes are not navigable — no reason to enter a class you've put away
- Preserve passing `tsc --noEmit` and `next build`
- Tailwind utility classes only — no arbitrary values

---

## Feature 1: Clickable Rows/Cards

### 1a — Exam list rows in class detail

**File:** `src/app/(faculty)/faculty/classes/[classId]/page.tsx`

The exam `<li>` items currently have only the `ex.title` wrapped in a `<Link>`. Replace the `<li>` with a full-row `<Link>` navigating to `/faculty/exams/${ex.id}`:

```tsx
<Link
  key={ex.id}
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
  <svg className="w-4 h-4 text-slate-300 group-hover:text-indigo-400 transition-colors shrink-0"
    fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
  </svg>
</Link>
```

The `<ul>` wrapper and `divide-y divide-slate-100` remain. Remove the inner `<Link>` that was wrapping only the title.

### 1b — Roster rows in exam roster

**File:** `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`

The row header `<div>` gains `onClick` and `cursor-pointer` so the entire row toggles the expand panel. The existing "Encode answers" / "Review" / "Continue" button stays but clicking the row and clicking the button do the same thing.

Change the row header `<div>`:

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

Rows where `!canEncode && !r.attempt` (exam not published, student hasn't started) remain non-clickable — the "Publish first" text is shown instead.

---

## Feature 2: Published Lock Badge on Edit Questions Card

**File:** `src/app/(faculty)/faculty/exams/[examId]/page.tsx`

The "Edit Questions" action card currently shows a `Complete` / `X missing` badge in all states. When the exam is `PUBLISHED` or `CLOSED`, replace that badge with a read-only lock indicator and simplify the subtitle.

```tsx
{/* Questions card badge */}
{exam.status === "DRAFT" ? (
  <Badge variant={questionCount === exam.totalItems ? "success" : "warning"}>
    {questionCount === exam.totalItems ? "Complete" : `${exam.totalItems - questionCount} missing`}
  </Badge>
) : (
  <Badge variant="default">
    🔒 Read-only
  </Badge>
)}

{/* Questions card subtitle */}
<p className="text-sm text-slate-400 mt-1">
  {exam.status === "DRAFT"
    ? `${questionCount}/${exam.totalItems} entered`
    : `${questionCount} questions`}
</p>
```

No other changes to the card. Navigation to the questions editor remains enabled for all statuses — the editor itself already enforces read-only mode.

---

## Feature 3: Class Archive

### Schema

**File:** `prisma/schema.prisma`

Add one nullable field to the `Class` model:

```prisma
model Class {
  // ... existing fields ...
  archivedAt DateTime?
}
```

Run: `npx prisma migrate dev --name add-class-archived-at`

Existing rows get `NULL` (active). No data loss.

### API Routes

**New file:** `src/app/api/classes/[classId]/archive/route.ts`

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export async function POST(
  _req: Request,
  { params }: { params: { classId: string } }
) {
  const user = await getCurrentUser();
  if (!user?.facultyId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const klass = await prisma.class.findUnique({ where: { id: params.classId } });
  if (!klass) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (klass.facultyId !== user.facultyId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.class.update({
    where: { id: params.classId },
    data: { archivedAt: new Date() },
  });
  return NextResponse.json({});
}
```

**New file:** `src/app/api/classes/[classId]/restore/route.ts`

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export async function POST(
  _req: Request,
  { params }: { params: { classId: string } }
) {
  const user = await getCurrentUser();
  if (!user?.facultyId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const klass = await prisma.class.findUnique({ where: { id: params.classId } });
  if (!klass) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (klass.facultyId !== user.facultyId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.class.update({
    where: { id: params.classId },
    data: { archivedAt: null },
  });
  return NextResponse.json({});
}
```

### Classes Page — Tab + Filtered Query

**File:** `src/app/(faculty)/faculty/classes/page.tsx`

The page receives `searchParams` and filters accordingly:

```ts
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
  // ...
}
```

**Tab strip** — rendered above the class grid:

```tsx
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
```

**Archived class cards** — same card design, but:
- `opacity-75` on the card wrapper
- Academic year badge replaced with an `Archived` badge (`variant="default"`)
- Card is **not** a `<Link>` — render as a plain `<div>`
- Shows a "Restore" button (ghost, small) that calls `/api/classes/[classId]/restore`

```tsx
// Archived tab card (not a Link, not navigable)
<div className="relative rounded-xl bg-white shadow-card p-6 opacity-75">
  <div className="flex items-start justify-between gap-3 mb-4">
    <div className="flex-1 min-w-0">
      <h2 className="font-semibold text-slate-900 text-base truncate">{c.name}</h2>
      <p className="text-xs text-slate-400 mt-0.5 font-mono">{c.code}</p>
    </div>
    <Badge variant="default">Archived</Badge>
  </div>
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-4 text-sm text-slate-500">
      <span>{c._count.enrollments} students</span>
      <span>{c._count.exams} exams</span>
    </div>
    <RestoreButton classId={c.id} />
  </div>
</div>
```

**`RestoreButton`** — small client component:

```tsx
// src/app/(faculty)/faculty/classes/RestoreButton.tsx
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

### Archive Button — Class Detail Page

**File:** `src/app/(faculty)/faculty/classes/[classId]/page.tsx`
**New file:** `src/app/(faculty)/faculty/classes/[classId]/ArchiveButton.tsx`

`ArchiveButton` is a small client component placed below the page header on the class detail page. It shows only when the class is active (`archivedAt === null`). After confirming, it calls `/api/classes/[classId]/archive` then navigates to `/faculty/classes`.

```tsx
// ArchiveButton.tsx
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
        <span className="text-xs text-slate-600">Archive this class? It will be hidden from your active list.</span>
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

**Placement in class detail page** — below the breadcrumb and title block, above the Students card:

```tsx
<div className="flex items-center justify-between">
  <div>
    <h1 className="page-title">{klass.name}</h1>
    <p className="body-text mt-1">{klass.code} · {klass.academicYear.label}</p>
  </div>
  <ArchiveButton classId={klass.id} />
</div>
```

The page server component passes `klass.archivedAt` if needed, but since archived classes are not navigable (no `<Link>` on the archived card), faculty will never reach the detail page of an archived class through normal navigation. `ArchiveButton` is always rendered on the detail page — it's safe because reaching the detail page implies the class is active.

---

## Files Changed Summary

| File | Change |
|---|---|
| `prisma/schema.prisma` | Add `archivedAt DateTime?` to `Class` |
| `prisma/migrations/…` | Auto-generated migration |
| `src/app/api/classes/[classId]/archive/route.ts` | New — POST sets `archivedAt` |
| `src/app/api/classes/[classId]/restore/route.ts` | New — POST clears `archivedAt` |
| `src/app/(faculty)/faculty/classes/page.tsx` | Tab strip, filtered query via `searchParams` |
| `src/app/(faculty)/faculty/classes/RestoreButton.tsx` | New client component |
| `src/app/(faculty)/faculty/classes/[classId]/page.tsx` | Add `ArchiveButton`, make exam rows clickable |
| `src/app/(faculty)/faculty/classes/[classId]/ArchiveButton.tsx` | New client component |
| `src/app/(faculty)/faculty/exams/[examId]/page.tsx` | Published lock badge on Edit Questions card |
| `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx` | Clickable roster rows |

---

## Success Criteria

1. `tsc --noEmit` passes with no errors
2. `next build` completes successfully
3. Clicking anywhere on an exam row in class detail navigates to `/faculty/exams/[examId]`
4. Clicking anywhere on a roster row (when exam is published/closed or student is scored) expands the answer panel
5. Edit Questions card shows `🔒 Read-only` badge for PUBLISHED and CLOSED exams
6. Archiving a class hides it from the Active tab and redirects to `/faculty/classes`
7. Archived tab shows archived classes with "Restore" button
8. Restoring a class moves it back to the Active tab
9. Archived class cards are not navigable (no link to class detail)
