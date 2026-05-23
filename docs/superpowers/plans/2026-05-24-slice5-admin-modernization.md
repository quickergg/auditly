# Slice 5: Admin UX Modernization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the Admin area from read-only CRUD screens into a modal-driven management workspace — create/edit academic years, create/edit faculty, edit students, lightweight student search, and visual hierarchy standardisation across all admin pages.

**Architecture:** Four new API routes + seven new client components + three modified server-component pages. All new routes follow the existing `requireRole` + Prisma pattern. All modals follow the `AddStudentModal` pattern (combined ESC + scroll-lock effect, onClick on overlay). No schema migrations. No new npm packages.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript 5, Tailwind CSS 3, Prisma 5.18, argon2 (Node.js runtime), existing design system (Badge, Button, Card, Input, Label, Table components).

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| Modify | `src/app/api/academic-years/route.ts` | Add POST handler |
| Create | `src/app/api/academic-years/[id]/route.ts` | PATCH activate year |
| Create | `src/app/api/users/route.ts` | POST create faculty |
| Create | `src/app/api/users/[id]/route.ts` | PATCH edit faculty or student |
| Create | `src/app/(admin)/admin/academic-years/CreateAcademicYearModal.tsx` | Create year modal + trigger |
| Create | `src/app/(admin)/admin/academic-years/ActivateYearButton.tsx` | Per-row activate button |
| Modify | `src/app/(admin)/admin/academic-years/page.tsx` | Wire modals, Badge, page-title |
| Create | `src/app/(admin)/admin/users/FacultyList.tsx` | Client wrapper: faculty table + edit modal state |
| Create | `src/app/(admin)/admin/users/AddFacultyModal.tsx` | Add faculty modal + trigger |
| Create | `src/app/(admin)/admin/users/EditFacultyModal.tsx` | Edit faculty modal |
| Create | `src/app/(admin)/admin/users/StudentList.tsx` | Client wrapper: student table + search + edit modal |
| Create | `src/app/(admin)/admin/users/EditStudentModal.tsx` | Edit student modal |
| Modify | `src/app/(admin)/admin/users/page.tsx` | Wire all client components, page-title |
| Modify | `src/app/(admin)/admin/page.tsx` | page-title, body-text, Badge for exam status |

---

## Task 1: API Routes

**Files:**
- Modify: `src/app/api/academic-years/route.ts`
- Create: `src/app/api/academic-years/[id]/route.ts`
- Create: `src/app/api/users/route.ts`
- Create: `src/app/api/users/[id]/route.ts`

### Context

The existing `GET /api/academic-years` route is in `src/app/api/academic-years/route.ts`. The `requireRole` helper is imported from `@/lib/rbac`. Prisma client from `@/lib/db`. Password hashing uses `argon2` (must declare `export const runtime = "nodejs"`).

Prisma unique-constraint violations throw errors with `code === "P2002"`.

### Steps

- [ ] **Step 1: Add POST to academic-years route**

Open `src/app/api/academic-years/route.ts`. The current file is:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["FACULTY", "ADMIN"]);
  if (!auth.ok) return auth.response;
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });
  return NextResponse.json({ academicYears: years });
}
```

Replace the entire file with:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["FACULTY", "ADMIN"]);
  if (!auth.ok) return auth.response;
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });
  return NextResponse.json({ academicYears: years });
}

export async function POST(req: Request) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { label, startsOn, endsOn, isActive } = body;

  if (!label || typeof label !== "string" || !label.trim()) {
    return NextResponse.json({ error: "Label is required." }, { status: 400 });
  }
  if (!startsOn || !endsOn) {
    return NextResponse.json({ error: "Start and end dates are required." }, { status: 400 });
  }
  const start = new Date(startsOn);
  const end = new Date(endsOn);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return NextResponse.json({ error: "Invalid date format." }, { status: 400 });
  }
  if (end <= start) {
    return NextResponse.json({ error: "End date must be after start date." }, { status: 400 });
  }

  try {
    let year;
    if (isActive) {
      year = await prisma.$transaction(async (tx) => {
        await tx.academicYear.updateMany({ data: { isActive: false } });
        return tx.academicYear.create({
          data: { label: label.trim(), startsOn: start, endsOn: end, isActive: true },
        });
      });
    } else {
      year = await prisma.academicYear.create({
        data: { label: label.trim(), startsOn: start, endsOn: end, isActive: false },
      });
    }
    return NextResponse.json({ academicYear: year }, { status: 201 });
  } catch (e: unknown) {
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002") {
      return NextResponse.json({ error: "Label already exists." }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create academic year." }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create PATCH academic-years/[id] route**

Create `src/app/api/academic-years/[id]/route.ts`:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  if (body.isActive !== true) {
    return NextResponse.json(
      { error: "Only activation (isActive: true) is supported." },
      { status: 400 }
    );
  }

  const existing = await prisma.academicYear.findUnique({ where: { id: params.id } });
  if (!existing) {
    return NextResponse.json({ error: "Academic year not found." }, { status: 404 });
  }

  const year = await prisma.$transaction(async (tx) => {
    await tx.academicYear.updateMany({ data: { isActive: false } });
    return tx.academicYear.update({
      where: { id: params.id },
      data: { isActive: true },
    });
  });

  return NextResponse.json({ academicYear: year });
}
```

- [ ] **Step 3: Create POST /api/users route**

Create `src/app/api/users/route.ts`:

```ts
import { NextResponse } from "next/server";
import argon2 from "argon2";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { role, email, password, firstName, lastName, employeeId } = body;

  if (role !== "FACULTY") {
    return NextResponse.json(
      { error: "Only FACULTY creation is supported via this route." },
      { status: 400 }
    );
  }
  if (!email || !password || !firstName || !lastName || !employeeId) {
    return NextResponse.json({ error: "All fields are required." }, { status: 400 });
  }

  const existingEmail = await prisma.user.findUnique({ where: { email } });
  if (existingEmail) {
    return NextResponse.json({ error: "Email already registered." }, { status: 400 });
  }

  const existingEmp = await prisma.facultyProfile.findUnique({ where: { employeeId } });
  if (existingEmp) {
    return NextResponse.json({ error: "Employee ID already in use." }, { status: 400 });
  }

  const passwordHash = await argon2.hash(password);

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { email, passwordHash, role: "FACULTY" },
    });
    await tx.facultyProfile.create({
      data: { userId: u.id, firstName, lastName, employeeId },
    });
    return u;
  });

  return NextResponse.json(
    { id: user.id, email: user.email, firstName, lastName, employeeId },
    { status: 201 }
  );
}
```

- [ ] **Step 4: Create PATCH /api/users/[id] route**

Create `src/app/api/users/[id]/route.ts`:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const user = await prisma.user.findUnique({
    where: { id: params.id },
    include: { faculty: true, student: true },
  });
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  // Never allow password changes through this route
  delete body.password;
  delete body.passwordHash;

  if (user.role === "FACULTY") {
    const { email, firstName, lastName, employeeId } = body;

    if (email && email !== user.email) {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return NextResponse.json({ error: "Email already in use." }, { status: 400 });
      await prisma.user.update({ where: { id: params.id }, data: { email } });
    }

    const profilePatch: Record<string, unknown> = {};
    if (firstName) profilePatch.firstName = firstName;
    if (lastName) profilePatch.lastName = lastName;
    if (employeeId && employeeId !== user.faculty?.employeeId) {
      const existing = await prisma.facultyProfile.findUnique({ where: { employeeId } });
      if (existing && existing.userId !== params.id) {
        return NextResponse.json({ error: "Employee ID already in use." }, { status: 400 });
      }
      profilePatch.employeeId = employeeId;
    }

    if (Object.keys(profilePatch).length > 0) {
      await prisma.facultyProfile.update({ where: { userId: params.id }, data: profilePatch });
    }
    return NextResponse.json({ ok: true });
  }

  if (user.role === "STUDENT") {
    const { email, firstName, lastName, studentNumber, yearLevel } = body;

    if (email && email !== user.email) {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return NextResponse.json({ error: "Email already in use." }, { status: 400 });
      await prisma.user.update({ where: { id: params.id }, data: { email } });
    }

    const profilePatch: Record<string, unknown> = {};
    if (firstName) profilePatch.firstName = firstName;
    if (lastName) profilePatch.lastName = lastName;
    if (studentNumber && studentNumber !== user.student?.studentNumber) {
      const existing = await prisma.studentProfile.findUnique({ where: { studentNumber } });
      if (existing && existing.userId !== params.id) {
        return NextResponse.json({ error: "Student number already in use." }, { status: 400 });
      }
      profilePatch.studentNumber = studentNumber;
    }
    if (yearLevel !== undefined) {
      const level = Number(yearLevel);
      if (!Number.isInteger(level) || level < 1 || level > 4) {
        return NextResponse.json({ error: "Year level must be 1–4." }, { status: 400 });
      }
      profilePatch.yearLevel = level;
    }

    if (Object.keys(profilePatch).length > 0) {
      await prisma.studentProfile.update({ where: { userId: params.id }, data: profilePatch });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Cannot edit ADMIN users." }, { status: 400 });
}
```

- [ ] **Step 5: TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 6: Commit**

```
git add src/app/api/academic-years/route.ts src/app/api/academic-years/[id]/route.ts src/app/api/users/route.ts src/app/api/users/[id]/route.ts
git commit -m "feat: admin API routes — academic year create/activate, faculty create, user edit"
```

---

## Task 2: Academic Years Page

**Files:**
- Create: `src/app/(admin)/admin/academic-years/CreateAcademicYearModal.tsx`
- Create: `src/app/(admin)/admin/academic-years/ActivateYearButton.tsx`
- Modify: `src/app/(admin)/admin/academic-years/page.tsx`

### Steps

- [ ] **Step 1: Create CreateAcademicYearModal.tsx**

Create `src/app/(admin)/admin/academic-years/CreateAcademicYearModal.tsx`:

```tsx
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function CreateAcademicYearModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [successLabel, setSuccessLabel] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  function handleOpen() {
    setLabel(""); setStartsOn(""); setEndsOn(""); setIsActive(false);
    setError(null); setSuccessLabel(null);
    setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/academic-years", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, startsOn, endsOn, isActive }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to create academic year.");
      return;
    }
    const d = await res.json();
    setSuccessLabel(d.academicYear.label);
    setTimeout(() => {
      setSuccessLabel(null);
      setOpen(false);
      router.refresh();
    }, 1500);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        Create Year
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Create Academic Year</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-5">
              {successLabel ? (
                <div role="status" className="flex items-center gap-3 py-6 justify-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100">
                    <svg className="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Year created</p>
                    <p className="text-xs text-slate-500 mt-0.5">{successLabel}</p>
                  </div>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  <div>
                    <Label htmlFor="ay-label">Label</Label>
                    <Input
                      id="ay-label"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="e.g. AY 2025–2026"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="ay-starts">Starts On</Label>
                      <Input
                        id="ay-starts"
                        type="date"
                        value={startsOn}
                        onChange={(e) => setStartsOn(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="ay-ends">Ends On</Label>
                      <Input
                        id="ay-ends"
                        type="date"
                        value={endsOn}
                        onChange={(e) => setEndsOn(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="ay-active"
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <label
                      htmlFor="ay-active"
                      className="text-sm text-slate-600 cursor-pointer select-none"
                    >
                      Set as active year
                    </label>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <Button type="submit" disabled={pending}>
                      {pending ? "Creating…" : "Create Year"}
                    </Button>
                    {error && <span className="text-sm text-red-600">{error}</span>}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Create ActivateYearButton.tsx**

Create `src/app/(admin)/admin/academic-years/ActivateYearButton.tsx`:

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ActivateYearButton({ yearId }: { yearId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function activate() {
    setPending(true);
    setError(null);
    const res = await fetch(`/api/academic-years/${yearId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: true }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to activate.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={activate}
        disabled={pending}
        className="text-xs px-2 py-0.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-50"
      >
        {pending ? "Activating…" : "Activate"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}
```

- [ ] **Step 3: Rewrite academic-years/page.tsx**

Replace `src/app/(admin)/admin/academic-years/page.tsx` with:

```tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { CreateAcademicYearModal } from "./CreateAcademicYearModal";
import { ActivateYearButton } from "./ActivateYearButton";

export default async function AcademicYearsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const years = await prisma.academicYear.findMany({
    include: { _count: { select: { classes: true } } },
    orderBy: { startsOn: "desc" },
  });

  return (
    <div className="space-y-4">
      <h1 className="page-title">Academic Years</h1>
      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">All years</h2>
          <CreateAcademicYearModal />
        </CardHeader>
        <CardBody>
          {years.length === 0 ? (
            <p className="text-sm text-slate-500">No academic years yet. Create one to get started.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Label</TH>
                    <TH>Starts</TH>
                    <TH>Ends</TH>
                    <TH>Classes</TH>
                    <TH>Status</TH>
                    <TH>Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {years.map((y) => (
                    <TR key={y.id}>
                      <TD className="font-medium">{y.label}</TD>
                      <TD>{new Date(y.startsOn).toLocaleDateString()}</TD>
                      <TD>{new Date(y.endsOn).toLocaleDateString()}</TD>
                      <TD>{y._count.classes}</TD>
                      <TD>
                        {y.isActive ? (
                          <Badge variant="success">Active</Badge>
                        ) : (
                          <Badge variant="default">Inactive</Badge>
                        )}
                      </TD>
                      <TD>
                        {!y.isActive && <ActivateYearButton yearId={y.id} />}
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

- [ ] **Step 4: TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 5: Commit**

```
git add src/app/(admin)/admin/academic-years/CreateAcademicYearModal.tsx src/app/(admin)/admin/academic-years/ActivateYearButton.tsx src/app/(admin)/admin/academic-years/page.tsx
git commit -m "feat: academic years page — create modal, activate button, Badge status, page-title"
```

---

## Task 3: Faculty Client Components

**Files:**
- Create: `src/app/(admin)/admin/users/AddFacultyModal.tsx`
- Create: `src/app/(admin)/admin/users/EditFacultyModal.tsx`
- Create: `src/app/(admin)/admin/users/FacultyList.tsx`

### Steps

- [ ] **Step 1: Create AddFacultyModal.tsx**

Create `src/app/(admin)/admin/users/AddFacultyModal.tsx`:

```tsx
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function AddFacultyModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [successName, setSuccessName] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  function handleOpen() {
    setFirstName(""); setLastName(""); setEmployeeId(""); setEmail(""); setPassword("");
    setError(null); setSuccessName(null);
    setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "FACULTY", email, password, firstName, lastName, employeeId }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to add faculty.");
      return;
    }
    setSuccessName(`${lastName}, ${firstName}`);
    setTimeout(() => {
      setSuccessName(null);
      setOpen(false);
      router.refresh();
    }, 1500);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        Add Faculty
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Add Faculty</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-5">
              {successName ? (
                <div role="status" className="flex items-center gap-3 py-6 justify-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100">
                    <svg className="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Faculty added</p>
                    <p className="text-xs text-slate-500 mt-0.5">{successName}</p>
                  </div>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="fac-first">First Name</Label>
                      <Input id="fac-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
                    </div>
                    <div>
                      <Label htmlFor="fac-last">Last Name</Label>
                      <Input id="fac-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="fac-emp">Employee ID</Label>
                    <Input id="fac-emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} placeholder="EMP-001" required />
                  </div>
                  <div>
                    <Label htmlFor="fac-email">Email</Label>
                    <Input id="fac-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </div>
                  <div>
                    <Label htmlFor="fac-pass">Password</Label>
                    <Input id="fac-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <Button type="submit" disabled={pending}>
                      {pending ? "Adding…" : "Add Faculty"}
                    </Button>
                    {error && <span className="text-sm text-red-600">{error}</span>}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Create EditFacultyModal.tsx**

Create `src/app/(admin)/admin/users/EditFacultyModal.tsx`:

```tsx
"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

type Props = {
  userId: string;
  firstName: string;
  lastName: string;
  employeeId: string;
  email: string;
  onClose: () => void;
  onSaved: () => void;
};

export function EditFacultyModal({
  userId,
  firstName: initFirst,
  lastName: initLast,
  employeeId: initEmpId,
  email: initEmail,
  onClose,
  onSaved,
}: Props) {
  const [firstName, setFirstName] = useState(initFirst);
  const [lastName, setLastName] = useState(initLast);
  const [employeeId, setEmployeeId] = useState(initEmpId);
  const [email, setEmail] = useState(initEmail);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch(`/api/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName, lastName, employeeId, email }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to save changes.");
      return;
    }
    onSaved();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-md bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Edit Faculty</h2>
            <p className="text-xs text-slate-400 mt-0.5">{initLast}, {initFirst}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-5 py-5">
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="ef-first">First Name</Label>
                <Input id="ef-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="ef-last">Last Name</Label>
                <Input id="ef-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </div>
            </div>
            <div>
              <Label htmlFor="ef-emp">Employee ID</Label>
              <Input id="ef-emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required />
            </div>
            <div>
              <Label htmlFor="ef-email">Email</Label>
              <Input id="ef-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="flex items-center gap-3 pt-1">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
              <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
              {error && <span className="text-sm text-red-600">{error}</span>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create FacultyList.tsx**

Create `src/app/(admin)/admin/users/FacultyList.tsx`:

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { EditFacultyModal } from "./EditFacultyModal";

export type FacultyRow = {
  id: string;
  facultyId: string;
  firstName: string;
  lastName: string;
  employeeId: string;
  email: string;
  joinedAt: string;
};

export function FacultyList({ faculty }: { faculty: FacultyRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<FacultyRow | null>(null);

  return (
    <>
      {editing && (
        <EditFacultyModal
          userId={editing.id}
          firstName={editing.firstName}
          lastName={editing.lastName}
          employeeId={editing.employeeId}
          email={editing.email}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}
      {faculty.length === 0 ? (
        <p className="text-sm text-slate-500">No faculty accounts.</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Employee ID</TH>
                <TH>Email</TH>
                <TH>Joined</TH>
                <TH>Actions</TH>
              </TR>
            </THead>
            <TBody>
              {faculty.map((f) => (
                <TR key={f.id} className="group">
                  <TD>{f.lastName}, {f.firstName}</TD>
                  <TD>{f.employeeId}</TD>
                  <TD>{f.email}</TD>
                  <TD>{f.joinedAt}</TD>
                  <TD>
                    <button
                      type="button"
                      onClick={() => setEditing(f)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                      aria-label={`Edit ${f.lastName}, ${f.firstName}`}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 4: TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 5: Commit**

```
git add src/app/(admin)/admin/users/AddFacultyModal.tsx src/app/(admin)/admin/users/EditFacultyModal.tsx src/app/(admin)/admin/users/FacultyList.tsx
git commit -m "feat: faculty management client components — add, edit, list with hover-reveal actions"
```

---

## Task 4: Student Client Components

**Files:**
- Create: `src/app/(admin)/admin/users/EditStudentModal.tsx`
- Create: `src/app/(admin)/admin/users/StudentList.tsx`

### Steps

- [ ] **Step 1: Create EditStudentModal.tsx**

Create `src/app/(admin)/admin/users/EditStudentModal.tsx`:

```tsx
"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

type Props = {
  userId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  yearLevel: number;
  email: string;
  onClose: () => void;
  onSaved: () => void;
};

export function EditStudentModal({
  userId,
  firstName: initFirst,
  lastName: initLast,
  studentNumber: initSN,
  yearLevel: initYL,
  email: initEmail,
  onClose,
  onSaved,
}: Props) {
  const [firstName, setFirstName] = useState(initFirst);
  const [lastName, setLastName] = useState(initLast);
  const [studentNumber, setStudentNumber] = useState(initSN);
  const [yearLevel, setYearLevel] = useState(String(initYL));
  const [email, setEmail] = useState(initEmail);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch(`/api/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName, lastName, studentNumber, yearLevel: Number(yearLevel), email }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to save changes.");
      return;
    }
    onSaved();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-md bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Edit Student</h2>
            <p className="text-xs text-slate-400 mt-0.5">{initLast}, {initFirst}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-5 py-5">
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="es-first">First Name</Label>
                <Input id="es-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="es-last">Last Name</Label>
                <Input id="es-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="es-sn">Student Number</Label>
                <Input id="es-sn" value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="es-yl">Year Level</Label>
                <Input
                  id="es-yl"
                  type="number"
                  min={1}
                  max={4}
                  value={yearLevel}
                  onChange={(e) => setYearLevel(e.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <Label htmlFor="es-email">Email</Label>
              <Input id="es-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="flex items-center gap-3 pt-1">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
              <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
              {error && <span className="text-sm text-red-600">{error}</span>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create StudentList.tsx**

Create `src/app/(admin)/admin/users/StudentList.tsx`:

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { EditStudentModal } from "./EditStudentModal";

export type StudentRow = {
  id: string;
  studentId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  yearLevel: number;
  email: string;
  joinedAt: string;
};

export function StudentList({ students }: { students: StudentRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<StudentRow | null>(null);

  const filtered = students.filter((s) =>
    [s.lastName, s.firstName, s.studentNumber]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  return (
    <>
      {editing && (
        <EditStudentModal
          userId={editing.id}
          firstName={editing.firstName}
          lastName={editing.lastName}
          studentNumber={editing.studentNumber}
          yearLevel={editing.yearLevel}
          email={editing.email}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}
      <div className="space-y-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or student number…"
          className="w-full max-w-sm rounded-lg border border-slate-200 px-3 py-1.5 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 transition-colors placeholder:text-slate-400"
        />
        {students.length === 0 ? (
          <p className="text-sm text-slate-500">No student accounts.</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-slate-500">No students match &ldquo;{query}&rdquo;.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <THead>
                <TR>
                  <TH>Name</TH>
                  <TH>Student #</TH>
                  <TH>Year</TH>
                  <TH>Email</TH>
                  <TH>Joined</TH>
                  <TH>Actions</TH>
                </TR>
              </THead>
              <TBody>
                {filtered.map((s) => (
                  <TR key={s.id} className="group">
                    <TD>{s.lastName}, {s.firstName}</TD>
                    <TD>{s.studentNumber}</TD>
                    <TD>{s.yearLevel}</TD>
                    <TD>{s.email}</TD>
                    <TD>{s.joinedAt}</TD>
                    <TD>
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                        aria-label={`Edit ${s.lastName}, ${s.firstName}`}
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </div>
    </>
  );
}
```

- [ ] **Step 3: TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 4: Commit**

```
git add src/app/(admin)/admin/users/EditStudentModal.tsx src/app/(admin)/admin/users/StudentList.tsx
git commit -m "feat: student management client components — edit modal, search-filtered list"
```

---

## Task 5: Users Page Integration

**Files:**
- Modify: `src/app/(admin)/admin/users/page.tsx`

### Steps

- [ ] **Step 1: Rewrite users/page.tsx**

Replace the entire contents of `src/app/(admin)/admin/users/page.tsx` with:

```tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { AddFacultyModal } from "./AddFacultyModal";
import { FacultyList, type FacultyRow } from "./FacultyList";
import { StudentList, type StudentRow } from "./StudentList";

export default async function UsersPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [facultyUsers, studentUsers] = await Promise.all([
    prisma.user.findMany({
      where: { role: "FACULTY" },
      include: { faculty: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT" },
      include: { student: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const faculty: FacultyRow[] = facultyUsers
    .filter((u) => u.faculty !== null)
    .map((u) => ({
      id: u.id,
      facultyId: u.faculty!.id,
      firstName: u.faculty!.firstName,
      lastName: u.faculty!.lastName,
      employeeId: u.faculty!.employeeId,
      email: u.email,
      joinedAt: new Date(u.createdAt).toLocaleDateString(),
    }));

  const students: StudentRow[] = studentUsers
    .filter((u) => u.student !== null)
    .map((u) => ({
      id: u.id,
      studentId: u.student!.id,
      firstName: u.student!.firstName,
      lastName: u.student!.lastName,
      studentNumber: u.student!.studentNumber,
      yearLevel: u.student!.yearLevel,
      email: u.email,
      joinedAt: new Date(u.createdAt).toLocaleDateString(),
    }));

  return (
    <div className="space-y-6">
      <h1 className="page-title">Users</h1>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Faculty ({faculty.length})</h2>
          <AddFacultyModal />
        </CardHeader>
        <CardBody>
          <FacultyList faculty={faculty} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-medium">Students ({students.length})</h2>
        </CardHeader>
        <CardBody>
          <StudentList students={students} />
        </CardBody>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 3: Commit**

```
git add src/app/(admin)/admin/users/page.tsx
git commit -m "feat: users page — wire faculty and student management client components"
```

---

## Task 6: Dashboard Visual Hierarchy

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

### Steps

- [ ] **Step 1: Rewrite admin/page.tsx**

Replace the entire contents of `src/app/(admin)/admin/page.tsx` with:

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

type ExamStatus = "DRAFT" | "PUBLISHED" | "CLOSED";
const statusVariant: Record<ExamStatus, "draft" | "published" | "closed"> = {
  DRAFT: "draft",
  PUBLISHED: "published",
  CLOSED: "closed",
};

export default async function AdminDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [facultyCount, studentCount, classCount, examCount, attemptCount, activeYear] =
    await Promise.all([
      prisma.user.count({ where: { role: "FACULTY" } }),
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.class.count(),
      prisma.exam.count(),
      prisma.examAttempt.count({ where: { status: "SUBMITTED" } }),
      prisma.academicYear.findFirst({ where: { isActive: true } }),
    ]);

  const recentExams = await prisma.exam.findMany({
    include: { class: { include: { faculty: true } } },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Admin Dashboard</h1>
        {activeYear && (
          <p className="body-text">Active year: {activeYear.label}</p>
        )}
      </div>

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
            <div className="text-xs text-slate-500">Scored</div>
            <div className="text-2xl font-bold">{attemptCount}</div>
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Quick Links</h2>
          </CardHeader>
          <CardBody className="space-y-2 text-sm">
            <Link href="/admin/users" className="block text-indigo-600 hover:text-indigo-700 hover:underline transition-colors">
              → Manage users (faculty &amp; students)
            </Link>
            <Link href="/admin/academic-years" className="block text-indigo-600 hover:text-indigo-700 hover:underline transition-colors">
              → Manage academic years
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Recent Exams</h2>
          </CardHeader>
          <CardBody>
            {recentExams.length === 0 ? (
              <p className="text-sm text-slate-500">No exams yet.</p>
            ) : (
              <div className="space-y-2">
                {recentExams.map((e) => (
                  <div key={e.id} className="flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium truncate max-w-[200px]">{e.title}</p>
                      <p className="text-xs text-slate-400">
                        {e.class.code} · {e.class.faculty.lastName}
                      </p>
                    </div>
                    <Badge variant={statusVariant[e.status as ExamStatus]}>
                      {e.status}
                    </Badge>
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

- [ ] **Step 2: TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 3: Commit**

```
git add src/app/(admin)/admin/page.tsx
git commit -m "feat: admin dashboard — page-title, body-text, Badge for exam status chips"
```

---

## Task 7: Build Verification

**Files:** none

### Steps

- [ ] **Step 1: Full TypeScript check**

```
cd K:\Capstone-Project\auditly-project && npx tsc --noEmit
```

Expected: zero errors.

- [ ] **Step 2: Production build**

```
cd K:\Capstone-Project\auditly-project && npm run build
```

Expected: "Compiled successfully". All admin pages included in the build output.

- [ ] **Step 3: Verify new files exist**

Check that all new files were created:
- `src/app/(admin)/admin/academic-years/CreateAcademicYearModal.tsx`
- `src/app/(admin)/admin/academic-years/ActivateYearButton.tsx`
- `src/app/(admin)/admin/users/FacultyList.tsx`
- `src/app/(admin)/admin/users/AddFacultyModal.tsx`
- `src/app/(admin)/admin/users/EditFacultyModal.tsx`
- `src/app/(admin)/admin/users/StudentList.tsx`
- `src/app/(admin)/admin/users/EditStudentModal.tsx`
- `src/app/api/academic-years/[id]/route.ts`
- `src/app/api/users/route.ts`
- `src/app/api/users/[id]/route.ts`

- [ ] **Step 4: Spot-check key patterns**

Grep for `page-title` in all three admin pages — should find matches:
- `src/app/(admin)/admin/page.tsx`
- `src/app/(admin)/admin/academic-years/page.tsx`
- `src/app/(admin)/admin/users/page.tsx`

Grep for `confirm(` in all files under `src/app/(admin)/` — should find zero matches.

Grep for `type="password"` in `AddFacultyModal.tsx` — should find one match.

- [ ] **Step 5: Final commit if any loose files**

```
git status
```

If clean: no action needed. If there are uncommitted changes, stage and commit them with an appropriate message.
