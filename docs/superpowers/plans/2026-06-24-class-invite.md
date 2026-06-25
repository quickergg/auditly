# Class Invite + Student Self-Registration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a token-based class invite system so faculty can share a link that lets students self-register and auto-enroll, then browse their classes and class-scoped exams.

**Architecture:** A `ClassInvite` Prisma model holds per-class invite tokens. Five API routes handle token generation, public validation, self-registration (with session cookie), existing-account join, and regeneration. A new `(join)` Next.js route group serves the public join page. The student side gains a `/student/classes` list and `/student/classes/[classId]` detail that reuses the existing `ExamsClient` scoped by class.

**Tech Stack:** Next.js 14 (App Router), Prisma 5.18 (SQLite), Zod, argon2, jose, Vitest, TypeScript.

---

## File Map

### New files
| Path | Responsibility |
|---|---|
| `src/lib/invite.ts` | `generateInviteToken()` + `buildActiveInviteWhere()` helpers |
| `src/lib/validation/invite.ts` | Zod schema for the self-registration form |
| `src/lib/__tests__/invite.test.ts` | Unit tests for invite utilities |
| `src/app/api/classes/[id]/invite/route.ts` | `POST` — idempotent generate |
| `src/app/api/classes/[id]/invite/regenerate/route.ts` | `POST` — revoke + create new |
| `src/app/api/invite/[token]/route.ts` | `GET` — public token validation |
| `src/app/api/invite/[token]/register/route.ts` | `POST` — self-registration + enrollment + session |
| `src/app/api/invite/[token]/join/route.ts` | `POST` — enroll existing logged-in student |
| `src/app/(faculty)/faculty/classes/[classId]/InviteStudentsModal.tsx` | Invite link modal component |
| `src/app/(join)/layout.tsx` | Minimal public layout (no AppShell) |
| `src/app/(join)/join/class/[token]/page.tsx` | Server component — join page orchestrator |
| `src/app/(join)/join/class/[token]/AutoJoinInvite.tsx` | Client component — auto-join for logged-in students |
| `src/app/(join)/join/class/[token]/RegisterForm.tsx` | Client component — self-registration form |
| `src/app/(student)/student/classes/page.tsx` | Student class list |
| `src/app/(student)/student/classes/[classId]/page.tsx` | Student class detail |

### Modified files
| Path | Change |
|---|---|
| `prisma/schema.prisma` | Add `ClassInvite` model + `Class.invites` back-relation |
| `src/app/(faculty)/faculty/classes/[classId]/page.tsx` | Add `InviteStudentsModal` to Students tab |
| `src/app/(student)/student/StudentNav.tsx` | Add Classes link between Dashboard and Exams |
| `src/app/(student)/student/exams/ExamsClient.tsx` | Add optional `emptyMessage` prop |

---

## Task 1: Prisma Schema + Migration

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add `ClassInvite` model and back-relation to `Class`**

Open `prisma/schema.prisma`. After the `ClassEnrollment` model, add:

```prisma
model ClassInvite {
  id        String    @id @default(cuid())
  classId   String
  class     Class     @relation(fields: [classId], references: [id], onDelete: Cascade)
  token     String    @unique
  createdAt DateTime  @default(now())
  revokedAt DateTime?
  expiresAt DateTime?

  @@index([classId])
}
```

In the `Class` model, add the back-relation line after the existing `enrollments` line:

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
  invites     ClassInvite[]     // ← add this line

  @@index([facultyId])
}
```

- [ ] **Step 2: Run migration**

```bash
npx prisma migrate dev --name add_class_invite
```

Expected output:
```
Applying migration `YYYYMMDDHHMMSS_add_class_invite`
Your database is now in sync with your schema.
```

A new file appears at `prisma/migrations/YYYYMMDDHHMMSS_add_class_invite/migration.sql`.

- [ ] **Step 3: Verify Prisma client regenerated**

```bash
npx prisma generate
```

Expected: `Generated Prisma Client`. After this, `prisma.classInvite` is available with full TypeScript types.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(db): add ClassInvite model for token-based class invites"
```

---

## Task 2: Invite Utilities + Validation Schema

**Files:**
- Create: `src/lib/invite.ts`
- Create: `src/lib/validation/invite.ts`

- [ ] **Step 1: Create `src/lib/invite.ts`**

```ts
import crypto from "crypto";

export function generateInviteToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function buildActiveInviteWhere(classId: string) {
  const now = new Date();
  return {
    classId,
    revokedAt: null,
    OR: [
      { expiresAt: null },
      { expiresAt: { gt: now } },
    ],
  };
}
```

- [ ] **Step 2: Create `src/lib/validation/invite.ts`**

```ts
import { z } from "zod";

export const STUDENT_NUMBER_REGEX = /^\d{4}-\d{5}-[A-Z]{2}-\d$/;

export const registerSchema = z.object({
  firstName:       z.string().min(1).max(80),
  lastName:        z.string().min(1).max(80),
  studentNumber:   z.string().regex(STUDENT_NUMBER_REGEX, "Invalid format — must be YYYY-XXXXX-LQ-0"),
  yearLevel:       z.coerce.number().int().min(1).max(6),
  email:           z.string().email().max(200),
  password:        z.string().min(6).max(200),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export type RegisterInput = z.infer<typeof registerSchema>;
```

- [ ] **Step 3: Check TypeScript**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/invite.ts src/lib/validation/invite.ts
git commit -m "feat(invite): add invite token utilities and registration validation schema"
```

---

## Task 3: Unit Tests for Invite Utilities

**Files:**
- Create: `src/lib/__tests__/invite.test.ts`

- [ ] **Step 1: Write tests**

Create `src/lib/__tests__/invite.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { generateInviteToken, buildActiveInviteWhere } from "@/lib/invite";

describe("generateInviteToken()", () => {
  it("returns a 64-character hex string", () => {
    const token = generateInviteToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns a different token each call", () => {
    expect(generateInviteToken()).not.toBe(generateInviteToken());
  });
});

describe("buildActiveInviteWhere()", () => {
  it("includes classId and revokedAt: null", () => {
    const where = buildActiveInviteWhere("class-abc");
    expect(where.classId).toBe("class-abc");
    expect(where.revokedAt).toBeNull();
  });

  it("includes OR with expiresAt: null and gt: now", () => {
    const before = new Date();
    const where = buildActiveInviteWhere("class-abc");
    const after = new Date();

    expect(where.OR).toHaveLength(2);
    expect(where.OR[0]).toEqual({ expiresAt: null });
    const gtDate = (where.OR[1] as { expiresAt: { gt: Date } }).expiresAt.gt;
    expect(gtDate >= before && gtDate <= after).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests**

```bash
npm test -- src/lib/__tests__/invite.test.ts
```

Expected: `2 describe blocks, 4 tests, all PASS`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/__tests__/invite.test.ts
git commit -m "test(invite): add unit tests for invite token utilities"
```

---

## Task 4: POST /api/classes/[id]/invite — Idempotent Generate

**Files:**
- Create: `src/app/api/classes/[id]/invite/route.ts`

- [ ] **Step 1: Create the route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { buildActiveInviteWhere, generateInviteToken } from "@/lib/invite";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const existing = await prisma.classInvite.findFirst({
    where: buildActiveInviteWhere(params.id),
  });

  if (existing) {
    return NextResponse.json({
      token: existing.token,
      createdAt: existing.createdAt.toISOString(),
    });
  }

  const invite = await prisma.classInvite.create({
    data: { classId: params.id, token: generateInviteToken() },
  });

  return NextResponse.json(
    { token: invite.token, createdAt: invite.createdAt.toISOString() },
    { status: 201 },
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/classes/[id]/invite/route.ts
git commit -m "feat(api): POST /api/classes/[id]/invite — idempotent invite generate"
```

---

## Task 5: POST /api/classes/[id]/invite/regenerate

**Files:**
- Create: `src/app/api/classes/[id]/invite/regenerate/route.ts`

- [ ] **Step 1: Create the route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { buildActiveInviteWhere, generateInviteToken } from "@/lib/invite";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const now = new Date();
  const invite = await prisma.$transaction(async (tx) => {
    await tx.classInvite.updateMany({
      where: buildActiveInviteWhere(params.id),
      data: { revokedAt: now },
    });
    return tx.classInvite.create({
      data: { classId: params.id, token: generateInviteToken() },
    });
  });

  return NextResponse.json(
    { token: invite.token, createdAt: invite.createdAt.toISOString() },
    { status: 201 },
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/classes/[id]/invite/regenerate/route.ts
git commit -m "feat(api): POST /api/classes/[id]/invite/regenerate — revoke and reissue"
```

---

## Task 6: GET /api/invite/[token] — Public Token Validation

**Files:**
- Create: `src/app/api/invite/[token]/route.ts`

- [ ] **Step 1: Create the directory structure and route**

The `[token]` directory will be shared with `register/` and `join/` subdirectories (Tasks 7 and 8).

Create `src/app/api/invite/[token]/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } },
) {
  const now = new Date();

  const invite = await prisma.classInvite.findUnique({
    where: { token: params.token },
    include: {
      class: {
        include: { faculty: true },
      },
    },
  });

  if (!invite) {
    return NextResponse.json({ valid: false, reason: "not_found" });
  }
  if (invite.revokedAt !== null) {
    return NextResponse.json({ valid: false, reason: "revoked" });
  }
  if (invite.expiresAt !== null && invite.expiresAt <= now) {
    return NextResponse.json({ valid: false, reason: "expired" });
  }

  return NextResponse.json({
    valid: true,
    className: invite.class.name,
    facultyName: `${invite.class.faculty.firstName} ${invite.class.faculty.lastName}`,
  });
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/invite/[token]/route.ts
git commit -m "feat(api): GET /api/invite/[token] — public token validation"
```

---

## Task 7: POST /api/invite/[token]/register — Self-Registration

**Files:**
- Create: `src/app/api/invite/[token]/register/route.ts`

- [ ] **Step 1: Create the route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { signSessionToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";
import { registerSchema } from "@/lib/validation/invite";
import { jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } },
) {
  const body = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }
  const { firstName, lastName, studentNumber, yearLevel, email, password } = parsed.data;

  const now = new Date();
  const invite = await prisma.classInvite.findUnique({
    where: { token: params.token },
  });

  const isActive =
    invite !== null &&
    invite.revokedAt === null &&
    (invite.expiresAt === null || invite.expiresAt > now);

  if (!isActive) {
    return NextResponse.json({ error: "invalid_invite" }, { status: 400 });
  }

  let userId: string;
  try {
    const passwordHash = await hashPassword(password);
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          role: "STUDENT",
          student: {
            create: { firstName, lastName, studentNumber, yearLevel },
          },
        },
        include: { student: true },
      });
      await tx.classEnrollment.create({
        data: { classId: invite.classId, studentId: user.student!.id },
      });
      return user;
    });
    userId = result.id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const fields = e.meta?.target;
      const fieldStr = Array.isArray(fields)
        ? fields.join(",")
        : String(fields ?? "");
      if (fieldStr.includes("email")) {
        return NextResponse.json({ error: "duplicate_email" }, { status: 409 });
      }
      return NextResponse.json(
        { error: "duplicate_student_number" },
        { status: 409 },
      );
    }
    throw e;
  }

  const sessionToken = await signSessionToken({ sub: userId, role: "STUDENT" });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/invite/[token]/register/route.ts
git commit -m "feat(api): POST /api/invite/[token]/register — student self-registration"
```

---

## Task 8: POST /api/invite/[token]/join — Enroll Existing Student

**Files:**
- Create: `src/app/api/invite/[token]/join/route.ts`

- [ ] **Step 1: Create the route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: { token: string } },
) {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const now = new Date();
  const invite = await prisma.classInvite.findUnique({
    where: { token: params.token },
  });

  const isActive =
    invite !== null &&
    invite.revokedAt === null &&
    (invite.expiresAt === null || invite.expiresAt > now);

  if (!isActive) {
    return NextResponse.json({ error: "invalid_invite" }, { status: 400 });
  }

  const studentId = auth.user.studentId!;
  const classId = invite.classId;

  const existing = await prisma.classEnrollment.findUnique({
    where: { classId_studentId: { classId, studentId } },
  });
  if (existing) {
    return NextResponse.json({ ok: true, classId });
  }

  await prisma.classEnrollment.create({ data: { classId, studentId } });

  return NextResponse.json({ ok: true, classId });
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/invite/[token]/join/route.ts
git commit -m "feat(api): POST /api/invite/[token]/join — enroll existing student account"
```

---

## Task 9: InviteStudentsModal + Faculty Class Page Update

**Files:**
- Create: `src/app/(faculty)/faculty/classes/[classId]/InviteStudentsModal.tsx`
- Modify: `src/app/(faculty)/faculty/classes/[classId]/page.tsx`

- [ ] **Step 1: Create `InviteStudentsModal.tsx`**

```tsx
"use client";
import { useEffect, useState } from "react";

interface InviteStudentsModalProps {
  classId: string;
  className: string;
}

type InviteState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "active"; token: string };

export function InviteStudentsModal({ classId, className }: InviteStudentsModalProps) {
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState<InviteState>({ status: "idle" });
  const [copied, setCopied] = useState(false);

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

  async function fetchInvite() {
    setInvite({ status: "loading" });
    try {
      const res = await fetch(`/api/classes/${classId}/invite`, { method: "POST" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setInvite({ status: "active", token: data.token });
    } catch {
      setInvite({ status: "error", message: "Failed to load invite link." });
    }
  }

  async function regenerate() {
    setInvite({ status: "loading" });
    try {
      const res = await fetch(`/api/classes/${classId}/invite/regenerate`, {
        method: "POST",
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setInvite({ status: "active", token: data.token });
    } catch {
      setInvite({ status: "error", message: "Failed to regenerate invite link." });
    }
  }

  async function copy(inviteUrl: string) {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleOpen() {
    setOpen(true);
    setCopied(false);
    fetchInvite();
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-600 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
          />
        </svg>
        Invite Students
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-xl bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Invite Students
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
                aria-label="Close"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-5">
              {invite.status === "loading" && (
                <div className="flex items-center justify-center py-8">
                  <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                </div>
              )}

              {invite.status === "error" && (
                <div className="space-y-3">
                  <p className="text-sm text-red-600 dark:text-red-400">
                    {invite.message}
                  </p>
                  <button
                    type="button"
                    onClick={fetchInvite}
                    className="text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
                  >
                    Try again
                  </button>
                </div>
              )}

              {invite.status === "active" && (() => {
                const inviteUrl = `${window.location.origin}/join/class/${invite.token}`;
                return (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-500 dark:text-zinc-400">
                      Anyone with this link can create a student account and join{" "}
                      <span className="font-medium text-slate-900 dark:text-zinc-100">
                        {className}
                      </span>
                      .
                    </p>

                    {/* URL + Copy — stacks on mobile */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        readOnly
                        value={inviteUrl}
                        onClick={(e) => (e.target as HTMLInputElement).select()}
                        className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-zinc-600 bg-slate-50 dark:bg-zinc-700/50 px-3 py-2 text-sm text-slate-700 dark:text-zinc-200 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => copy(inviteUrl)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 active:bg-brand-800 transition-colors shrink-0"
                      >
                        {copied ? (
                          <>
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                            Copied!
                          </>
                        ) : (
                          "Copy"
                        )}
                      </button>
                    </div>

                    {/* Regenerate */}
                    <div>
                      <button
                        type="button"
                        onClick={regenerate}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-600 px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors"
                      >
                        Regenerate invite
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Update the faculty class page — import and place `InviteStudentsModal`**

In `src/app/(faculty)/faculty/classes/[classId]/page.tsx`, add the import at the top with the other local imports:

```tsx
import { InviteStudentsModal } from "./InviteStudentsModal";
```

Find the Students tab header row (currently has only `<AddStudentModal classId={klass.id} />`):

```tsx
<div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-700">
  <div className="flex items-center gap-2">
    <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
      Enrolled Students
    </h2>
    <Badge variant="info">{enrollments.length}</Badge>
  </div>
  <AddStudentModal classId={klass.id} />
</div>
```

Replace the action side with a flex group containing both buttons:

```tsx
<div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-700">
  <div className="flex items-center gap-2">
    <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
      Enrolled Students
    </h2>
    <Badge variant="info">{enrollments.length}</Badge>
  </div>
  <div className="flex items-center gap-2">
    <InviteStudentsModal classId={klass.id} className={klass.name} />
    <AddStudentModal classId={klass.id} />
  </div>
</div>
```

- [ ] **Step 3: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/(faculty)/faculty/classes/[classId]/InviteStudentsModal.tsx
git add src/app/(faculty)/faculty/classes/[classId]/page.tsx
git commit -m "feat(faculty): add InviteStudentsModal to class Students tab"
```

---

## Task 10: (join) Route Group Layout + AutoJoinInvite Component

**Files:**
- Create: `src/app/(join)/layout.tsx`
- Create: `src/app/(join)/join/class/[token]/AutoJoinInvite.tsx`

- [ ] **Step 1: Create the minimal join layout**

Create `src/app/(join)/layout.tsx`:

```tsx
export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-900 flex items-center justify-center px-4 py-12">
      {children}
    </div>
  );
}
```

- [ ] **Step 2: Create `AutoJoinInvite.tsx`**

Create `src/app/(join)/join/class/[token]/AutoJoinInvite.tsx`:

```tsx
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function AutoJoinInvite({ token }: { token: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch(`/api/invite/${token}/join`, { method: "POST" })
      .then((res) => {
        if (!res.ok) { setFailed(true); return; }
        router.replace("/student/classes");
      })
      .catch(() => setFailed(true));
  }, [token, router]);

  if (failed) {
    return (
      <div className="w-full max-w-md text-center space-y-2">
        <p className="text-slate-600 dark:text-zinc-400 text-sm">
          Could not join this class. The invite may no longer be valid.
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center py-8">
      <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
```

- [ ] **Step 3: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/(join)/layout.tsx src/app/(join)/join/class/[token]/AutoJoinInvite.tsx
git commit -m "feat(join): add (join) route group layout and AutoJoinInvite client component"
```

---

## Task 11: RegisterForm Client Component

**Files:**
- Create: `src/app/(join)/join/class/[token]/RegisterForm.tsx`

- [ ] **Step 1: Create `RegisterForm.tsx`**

```tsx
"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

const STUDENT_NUMBER_REGEX = /^\d{4}-\d{5}-[A-Z]{2}-\d$/;

function formatStudentNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 9);
  if (digits.length === 0) return "";
  if (digits.length <= 4) return digits;
  if (digits.length < 9) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 9)}-LQ-0`;
}

const API_ERRORS: Record<string, string> = {
  duplicate_email:
    "An account with this email already exists. Sign in and join instead.",
  duplicate_student_number: "This student number is already registered.",
  invalid_invite: "This invite link is no longer valid.",
};

interface RegisterFormProps {
  token: string;
  className: string;
  facultyName: string;
}

export function RegisterForm({ token, className, facultyName }: RegisterFormProps) {
  const router = useRouter();
  const snRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    studentNumber: "",
    yearLevel: "1",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function set(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [k]: e.target.value }));
  }

  function handleStudentNumber(e: React.ChangeEvent<HTMLInputElement>) {
    const formatted = formatStudentNumber(e.target.value);
    setForm((prev) => ({ ...prev, studentNumber: formatted }));
    requestAnimationFrame(() => {
      const len = formatted.length;
      snRef.current?.setSelectionRange(len, len);
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!STUDENT_NUMBER_REGEX.test(form.studentNumber)) {
      setError("Invalid format — must be YYYY-XXXXX-LQ-0");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    setError(null);
    const res = await fetch(`/api/invite/${token}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setPending(false);
    if (res.ok) {
      router.replace("/student/classes");
      return;
    }
    const data = await res.json().catch(() => ({}));
    setError(API_ERRORS[data.error] ?? "Something went wrong. Please try again.");
  }

  const signInUrl = `/login?next=${encodeURIComponent(`/join/class/${token}`)}`;

  return (
    <div className="w-full max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">
          Join {className}
        </h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
          Taught by {facultyName}
        </p>
        <p className="text-sm text-slate-500 dark:text-zinc-400 mt-3">
          Create your student account to join this class.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="sn">Student #</Label>
            <Input
              ref={snRef}
              id="sn"
              value={form.studentNumber}
              onChange={handleStudentNumber}
              required
              placeholder="2025-12345-LQ-0"
            />
            <p className="mt-1 text-xs text-slate-400">Format: 2025-12345-LQ-0</p>
          </div>
          <div>
            <Label htmlFor="yl">Year Level</Label>
            <Input
              id="yl"
              type="number"
              min={1}
              max={6}
              value={form.yearLevel}
              onChange={set("yearLevel")}
              required
            />
          </div>
          <div>
            <Label htmlFor="fn">First Name</Label>
            <Input id="fn" value={form.firstName} onChange={set("firstName")} required />
          </div>
          <div>
            <Label htmlFor="ln">Last Name</Label>
            <Input id="ln" value={form.lastName} onChange={set("lastName")} required />
          </div>
        </div>

        <div>
          <Label htmlFor="em">Email</Label>
          <Input id="em" type="email" value={form.email} onChange={set("email")} required />
        </div>
        <div>
          <Label htmlFor="pw">Password</Label>
          <Input
            id="pw"
            type="password"
            value={form.password}
            onChange={set("password")}
            required
          />
        </div>
        <div>
          <Label htmlFor="cpw">Confirm Password</Label>
          <Input
            id="cpw"
            type="password"
            value={form.confirmPassword}
            onChange={set("confirmPassword")}
            required
          />
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2.5">
            <svg
              className="w-4 h-4 text-red-500 shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <circle cx="12" cy="12" r="10" strokeWidth="2" />
              <line x1="12" y1="8" x2="12" y2="12" strokeWidth="2" />
              <line x1="12" y1="16" x2="12.01" y2="16" strokeWidth="2" />
            </svg>
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
          </div>
        )}

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating account…" : "Create account and join"}
        </Button>
      </form>

      <div className="text-center pt-2">
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Already have an account?{" "}
          <Link
            href={signInUrl}
            className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Sign in and join this class
          </Link>
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/(join)/join/class/[token]/RegisterForm.tsx
git commit -m "feat(join): add RegisterForm client component for student self-registration"
```

---

## Task 12: Join Page Server Component

**Files:**
- Create: `src/app/(join)/join/class/[token]/page.tsx`

- [ ] **Step 1: Create the server component**

```tsx
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { AutoJoinInvite } from "./AutoJoinInvite";
import { RegisterForm } from "./RegisterForm";

export default async function JoinClassPage({
  params,
}: {
  params: { token: string };
}) {
  const { token } = params;

  // Validate invite directly via Prisma (server-side only — not via HTTP)
  const now = new Date();
  const invite = await prisma.classInvite.findUnique({
    where: { token },
    include: { class: { include: { faculty: true } } },
  });

  const isActive =
    invite !== null &&
    invite.revokedAt === null &&
    (invite.expiresAt === null || invite.expiresAt > now);

  // Detect current session
  const user = await getCurrentUser();

  // Non-student session (faculty, admin) — block access
  if (user && user.role !== "STUDENT") {
    return (
      <div className="w-full max-w-md text-center">
        <p className="text-slate-600 dark:text-zinc-400 text-sm">
          This link is for students only.
        </p>
      </div>
    );
  }

  // Invalid invite — show clean error, no form
  if (!isActive) {
    return (
      <div className="w-full max-w-md text-center space-y-2">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
          This invite link is not valid.
        </h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          It may have been revoked or never existed. Contact your faculty for a new
          link.
        </p>
      </div>
    );
  }

  // Logged-in student — auto-join without showing the form
  if (user && user.role === "STUDENT") {
    return <AutoJoinInvite token={token} />;
  }

  // No session + valid invite — show registration form
  const className = invite.class.name;
  const facultyName = `${invite.class.faculty.firstName} ${invite.class.faculty.lastName}`;

  return (
    <RegisterForm token={token} className={className} facultyName={facultyName} />
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/(join)/join/class/[token]/page.tsx
git commit -m "feat(join): add join page server component"
```

---

## Task 13: ExamsClient `emptyMessage` Prop

**Files:**
- Modify: `src/app/(student)/student/exams/ExamsClient.tsx`

- [ ] **Step 1: Add optional `emptyMessage` prop**

In `ExamsClient.tsx`, update the `ExamsClientProps` interface:

```tsx
interface ExamsClientProps {
  attempts: Attempt[];
  emptyMessage?: string;
}
```

Update the function signature:

```tsx
export function ExamsClient({ attempts, emptyMessage }: ExamsClientProps) {
```

Find the empty state `<EmptyState ...>` block inside the `filtered.length === 0` branch. Currently it reads:

```tsx
<EmptyState
  icon={...}
  title={
    filter === "All"
      ? "No exam results yet"
      : `No ${filter.toLowerCase()} exams`
  }
  message={
    filter === "All"
      ? "Your results will appear here after faculty records your scores."
      : `You have no ${filter.toLowerCase()} exams.`
  }
/>
```

Replace it with:

```tsx
<EmptyState
  icon={
    <svg
      className="w-7 h-7"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2"
      />
    </svg>
  }
  title={
    filter === "All"
      ? (emptyMessage ?? "No exam results yet")
      : `No ${filter.toLowerCase()} exams`
  }
  message={
    filter === "All" && !emptyMessage
      ? "Your results will appear here after faculty records your scores."
      : filter !== "All"
      ? `You have no ${filter.toLowerCase()} exams.`
      : undefined
  }
/>
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/(student)/student/exams/ExamsClient.tsx
git commit -m "feat(student): add optional emptyMessage prop to ExamsClient"
```

---

## Task 14: Student Classes List Page

**Files:**
- Create: `src/app/(student)/student/classes/page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";

export default async function StudentClassesPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId: user.studentId! },
    include: {
      class: {
        include: {
          faculty: true,
          academicYear: true,
          _count: { select: { exams: { where: { archivedAt: null } } } },
        },
      },
    },
    orderBy: { class: { createdAt: "desc" } },
  });

  return (
    <div className="space-y-6">
      <h1 className="page-title">Classes</h1>

      {enrollments.length === 0 ? (
        <EmptyState
          icon={
            <svg
              className="w-7 h-7"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-2 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
              />
            </svg>
          }
          title="No classes yet"
          message="Your classes will appear here once you join via an invite link."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {enrollments.map(({ class: klass }) => (
            <Link
              key={klass.id}
              href={`/student/classes/${klass.id}`}
              className="block group focus-visible:outline-none"
            >
              <Card hoverable>
                <CardBody>
                  <p className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                    {klass.code}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-zinc-300 mt-0.5">
                    {klass.name}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-zinc-500 mt-2">
                    {klass.faculty.firstName} {klass.faculty.lastName}
                    {" · "}
                    {klass._count.exams} exam
                    {klass._count.exams !== 1 ? "s" : ""}
                  </p>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/(student)/student/classes/page.tsx
git commit -m "feat(student): add /student/classes list page"
```

---

## Task 15: Student Class Detail Page

**Files:**
- Create: `src/app/(student)/student/classes/[classId]/page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { ExamsClient } from "@/app/(student)/student/exams/ExamsClient";

export default async function StudentClassDetailPage({
  params,
}: {
  params: { classId: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const { classId } = params;
  const studentId = user.studentId!;

  // Verify enrollment
  const enrollment = await prisma.classEnrollment.findUnique({
    where: { classId_studentId: { classId, studentId } },
  });
  if (!enrollment) redirect("/student/classes");

  const klass = await prisma.class.findUnique({
    where: { id: classId },
    include: { faculty: true, academicYear: true },
  });
  if (!klass) redirect("/student/classes");

  // Fetch attempts scoped to this class only
  const attempts = await prisma.examAttempt.findMany({
    where: { studentId, status: "SUBMITTED", exam: { classId } },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
    },
    orderBy: { enteredAt: "desc" },
  });

  // Same results-published sanitization as /student/exams
  const sanitized = attempts.map((a) => ({
    ...a,
    percent: a.exam.resultsPublished ? a.percent : null,
    passed:  a.exam.resultsPublished ? a.passed  : null,
    score:   a.exam.resultsPublished ? a.score   : null,
  }));

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
        <Link
          href="/student/classes"
          className="text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors"
        >
          Classes
        </Link>
        <span className="text-slate-300 dark:text-zinc-600" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700 dark:text-zinc-300 font-medium">
          {klass.code}
        </span>
      </nav>

      {/* Page header */}
      <div>
        <h1 className="page-title">{klass.code}</h1>
        <p className="body-text mt-1">
          {klass.faculty.firstName} {klass.faculty.lastName}
          {klass.academicYear ? ` · ${klass.academicYear.label}` : ""}
        </p>
      </div>

      {/* Class-scoped exam list */}
      <ExamsClient
        attempts={sanitized}
        emptyMessage="No exams available for this class yet."
      />
    </div>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/(student)/student/classes/[classId]/page.tsx
git commit -m "feat(student): add /student/classes/[classId] detail page"
```

---

## Task 16: StudentNav Update + Full TypeScript Verification

**Files:**
- Modify: `src/app/(student)/student/StudentNav.tsx`

- [ ] **Step 1: Add Classes link to student nav**

In `src/app/(student)/student/StudentNav.tsx`, update the `links` array:

```tsx
const links = [
  { href: "/student",               label: "Dashboard",     exact: true  },
  { href: "/student/classes",       label: "Classes",       exact: false },
  { href: "/student/exams",         label: "Exams",         exact: false },
  { href: "/student/notifications", label: "Notifications", exact: false },
];
```

- [ ] **Step 2: Run full TypeScript check across the entire project**

```bash
npx tsc --noEmit
```

Expected: no errors across all new and modified files.

- [ ] **Step 3: Run full test suite**

```bash
npm test
```

Expected: all existing tests pass (no regressions). New invite utility tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/app/(student)/student/StudentNav.tsx
git commit -m "feat(student): add Classes to student navigation"
```

---

## Task 17: End-to-End Verification

No code changes. Manual verification of all flows in a running dev server.

- [ ] **Step 1: Start dev server**

```bash
npm run dev
```

- [ ] **Step 2: Faculty invite flow**

1. Log in as a faculty account.
2. Navigate to a class page → Students tab.
3. Confirm "Invite Students" button appears to the left of "Add Student."
4. Click "Invite Students" — modal opens, spinner shows, then invite URL appears.
5. Click "Copy" — button briefly shows "Copied!".
6. Click "Regenerate invite" — spinner, then a new URL appears.
7. Close the modal (X button and clicking backdrop both work).
8. Reopen the modal — same URL is shown (idempotent generate).

- [ ] **Step 3: New student registration via invite link**

1. Paste the copied invite URL into a private/incognito browser tab.
2. Confirm: page shows "Join [Class Name]" heading, faculty name, registration form.
3. Fill in the form with valid data and click "Create account and join."
4. Confirm: redirect to `/student/classes`.
5. Confirm: the class card appears on the Classes page.
6. Click the class card — confirm class detail page shows "No exams available for this class yet." (assuming no exams exist).

- [ ] **Step 4: Existing student sign-in-to-join flow**

1. Open the invite URL while logged out.
2. Click "Sign in and join this class."
3. Confirm: redirect to `/login?next=%2Fjoin%2Fclass%2F[token]`.
4. Log in as an existing student account.
5. Confirm: redirect back to the join page, auto-join runs, redirect to `/student/classes`.
6. Confirm: the class appears in the Classes list.

- [ ] **Step 5: Invalid invite**

1. Manually open `/join/class/invalidtoken`.
2. Confirm: "This invite link is not valid." message appears, no form.

- [ ] **Step 6: Faculty/admin session opening invite link**

1. Log in as faculty. Open the invite URL.
2. Confirm: "This link is for students only." message, no form.

- [ ] **Step 7: Duplicate registration**

1. Try registering with an email that already exists.
2. Confirm: error message "An account with this email already exists. Sign in and join instead."

- [ ] **Step 8: Student navigation**

1. Log in as the newly registered student.
2. Confirm nav shows: Dashboard · Classes · Exams · Notifications.
3. Confirm existing `/student/exams` flat view still works.

- [ ] **Step 9: Existing faculty flows not broken**

1. Log in as faculty.
2. Create a class, add a student via "Add Student" — confirm still works.
3. Add an exam — confirm still works.
4. OMR upload flow — confirm still accessible.
