# AUDITLY Slice 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a working Next.js 14 app where faculty can log in, create a class, enroll students, create a 75-item MCQ (A–E) exam with answer key, manually enter each student's answers, and view auto-scored pass/fail results on `http://localhost:3000`.

**Architecture:** Single Next.js App Router app. UI in React + Tailwind. Backend in Next.js Route Handlers. Prisma ORM with SQLite (dev) and Postgres-ready schema. Auth via argon2 + JWT in httpOnly cookies, enforced by middleware + per-route RBAC.

**Tech Stack:** Node 20, Next.js 14, React 18, TypeScript 5, Tailwind 3, Prisma 5, SQLite, argon2, jose, zod, vitest.

**Spec:** `docs/superpowers/specs/2026-05-20-auditly-slice1-design.md`

**Working directory for all commands:** `K:\Capstone-Project\auditly-project`

---

## Conventions used in this plan

- All shell commands assume PowerShell (Windows). Bash equivalents are mentioned where syntax differs.
- File paths are repo-relative unless otherwise noted.
- "Commit" steps use a single conventional-commits message. Hooks must not be skipped.
- TDD is used where the function is pure or critical (scoring, auth helpers). UI scaffolding and CRUD route handlers are verified by integration tests in Task 15, not per-route TDD — this is a pragmatic choice noted in the spec.
- The repo is not yet a git repo; Task 1 initializes it.

---

## Task 1: Initialize Next.js project, dependencies, tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `tailwind.config.ts`, `postcss.config.js`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, `.gitignore`, `.env.example`, `.env`, `vitest.config.ts`

- [ ] **Step 1: Create `package.json`**

Write `package.json`:

```json
{
  "name": "auditly",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test": "vitest run",
    "test:watch": "vitest",
    "db:migrate": "prisma migrate dev",
    "db:seed": "tsx prisma/seed.ts",
    "db:studio": "prisma studio",
    "db:reset": "prisma migrate reset --force"
  },
  "prisma": {
    "seed": "tsx prisma/seed.ts"
  },
  "dependencies": {
    "next": "14.2.5",
    "react": "18.3.1",
    "react-dom": "18.3.1",
    "@prisma/client": "5.18.0",
    "argon2": "0.40.3",
    "jose": "5.6.3",
    "zod": "3.23.8",
    "clsx": "2.1.1"
  },
  "devDependencies": {
    "typescript": "5.5.4",
    "@types/node": "20.14.10",
    "@types/react": "18.3.3",
    "@types/react-dom": "18.3.0",
    "tailwindcss": "3.4.7",
    "postcss": "8.4.40",
    "autoprefixer": "10.4.19",
    "prisma": "5.18.0",
    "tsx": "4.16.2",
    "vitest": "1.6.0",
    "@vitest/coverage-v8": "1.6.0",
    "eslint": "8.57.0",
    "eslint-config-next": "14.2.5"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run:
```powershell
npm install
```

Expected: completes without fatal errors. argon2 will build/download a prebuilt binary; if it fails, see Task 1 Step 2b.

- [ ] **Step 2b (only if Step 2 failed on argon2):** Fall back to `bcryptjs`.

Edit `package.json`: replace `"argon2": "0.40.3"` with `"bcryptjs": "2.4.3"` and add `"@types/bcryptjs": "2.4.6"` to devDependencies. Re-run `npm install`. Note this choice — Task 4's `lib/auth.ts` includes the bcryptjs variant.

- [ ] **Step 3: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "ES2022"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Create `next.config.mjs`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};
export default nextConfig;
```

- [ ] **Step 5: Configure Tailwind**

Create `tailwind.config.ts`:
```ts
import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {} },
  plugins: [],
};
export default config;
```

Create `postcss.config.js`:
```js
module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

Create `src/app/globals.css`:
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root { color-scheme: light; }
body { @apply bg-slate-50 text-slate-900; }
```

- [ ] **Step 6: Create root `layout.tsx` and placeholder root page**

`src/app/layout.tsx`:
```tsx
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AUDITLY",
  description: "PUP Lopez BSA Qualifying Exam Checker",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
```

`src/app/page.tsx`:
```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "FACULTY") redirect("/faculty");
  if (user.role === "STUDENT") redirect("/student");
  if (user.role === "ADMIN") redirect("/admin");
  redirect("/login");
}
```

Note: `getCurrentUser` does not exist yet — this file will compile-fail until Task 4. That's intentional; we wire it now and unblock it then.

- [ ] **Step 7: Create `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

- [ ] **Step 8: Create `.gitignore`, `.env.example`, `.env`**

`.gitignore`:
```
node_modules
.next
out
.env
.env.local
*.db
*.db-journal
prisma/migrations/dev.db*
coverage
tmp
.DS_Store
```

`.env.example`:
```
DATABASE_URL="file:./dev.db"
AUTH_SECRET="change-me-to-a-32-char-random-string"
```

`.env` (copy of example with a real dev secret):
```
DATABASE_URL="file:./dev.db"
AUTH_SECRET="dev-secret-please-rotate-in-prod-32ch"
```

- [ ] **Step 9: Initialize git and make initial commit**

```powershell
git init
git add .
git commit -m "chore: scaffold Next.js + Tailwind + vitest + Prisma deps"
```

Expected: initial commit recorded. (If git is not installed, install it before continuing — every task ends in a commit.)

---

## Task 2: Prisma schema and initial migration

**Files:**
- Create: `prisma/schema.prisma`
- Create: `src/lib/db.ts`

- [ ] **Step 1: Write `prisma/schema.prisma`**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

enum Role {
  ADMIN
  FACULTY
  STUDENT
}

enum ExamStatus {
  DRAFT
  PUBLISHED
  CLOSED
}

enum AttemptStatus {
  IN_PROGRESS
  SUBMITTED
}

enum Choice {
  A
  B
  C
  D
  E
}

model User {
  id            String   @id @default(cuid())
  email         String   @unique
  passwordHash  String
  role          Role
  createdAt     DateTime @default(now())

  faculty       FacultyProfile?
  student       StudentProfile?
  notifications Notification[]
}

model FacultyProfile {
  id         String  @id @default(cuid())
  userId     String  @unique
  user       User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  firstName  String
  lastName   String
  employeeId String  @unique

  classes    Class[]
  enteredAttempts ExamAttempt[] @relation("enteredBy")
}

model StudentProfile {
  id            String  @id @default(cuid())
  userId        String  @unique
  user          User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  firstName     String
  lastName      String
  studentNumber String  @unique
  yearLevel     Int

  enrollments   ClassEnrollment[]
  attempts      ExamAttempt[]
}

model AcademicYear {
  id       String   @id @default(cuid())
  label    String   @unique
  startsOn DateTime
  endsOn   DateTime
  isActive Boolean  @default(false)
  classes  Class[]
}

model Class {
  id             String   @id @default(cuid())
  name           String
  code           String
  facultyId      String
  faculty        FacultyProfile @relation(fields: [facultyId], references: [id])
  academicYearId String
  academicYear   AcademicYear   @relation(fields: [academicYearId], references: [id])
  createdAt      DateTime @default(now())

  enrollments    ClassEnrollment[]
  exams          Exam[]

  @@index([facultyId])
}

model ClassEnrollment {
  classId   String
  studentId String
  class     Class           @relation(fields: [classId], references: [id], onDelete: Cascade)
  student   StudentProfile  @relation(fields: [studentId], references: [id], onDelete: Cascade)

  @@id([classId, studentId])
}

model Exam {
  id             String      @id @default(cuid())
  classId        String
  class          Class       @relation(fields: [classId], references: [id], onDelete: Cascade)
  title          String
  instructions   String      @default("")
  totalItems     Int         @default(75)
  passingPercent Int         @default(75)
  status         ExamStatus  @default(DRAFT)
  createdAt      DateTime    @default(now())

  questions      Question[]
  attempts       ExamAttempt[]

  @@index([classId])
}

model Question {
  id            String  @id @default(cuid())
  examId        String
  exam          Exam    @relation(fields: [examId], references: [id], onDelete: Cascade)
  number        Int
  prompt        String
  choiceA       String
  choiceB       String
  choiceC       String
  choiceD       String
  choiceE       String
  correctChoice Choice

  attemptAnswers AttemptAnswer[]

  @@unique([examId, number])
}

model ExamAttempt {
  id                 String        @id @default(cuid())
  examId             String
  exam               Exam          @relation(fields: [examId], references: [id], onDelete: Cascade)
  studentId          String
  student            StudentProfile @relation(fields: [studentId], references: [id])
  score              Int?
  percent            Float?
  passed             Boolean?
  enteredByFacultyId String?
  enteredBy          FacultyProfile? @relation("enteredBy", fields: [enteredByFacultyId], references: [id])
  enteredAt          DateTime?
  status             AttemptStatus @default(IN_PROGRESS)

  answers            AttemptAnswer[]

  @@unique([examId, studentId])
  @@index([examId])
}

model AttemptAnswer {
  id         String   @id @default(cuid())
  attemptId  String
  attempt    ExamAttempt @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  questionId String
  question   Question @relation(fields: [questionId], references: [id])
  chosen     Choice?
  isCorrect  Boolean  @default(false)

  @@unique([attemptId, questionId])
  @@index([attemptId])
}

model Notification {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  type      String
  payload   String   // JSON-encoded; SQLite has no native JSON
  readAt    DateTime?
  createdAt DateTime @default(now())

  @@index([userId, readAt])
}
```

- [ ] **Step 2: Run the initial migration**

```powershell
npx prisma migrate dev --name init
```

Expected: prints "Your database is now in sync with your schema." and creates `prisma/migrations/<timestamp>_init/migration.sql` plus `prisma/dev.db`. The Prisma Client is generated.

- [ ] **Step 3: Create `src/lib/db.ts` (Prisma singleton)**

```ts
import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") global.__prisma = prisma;
```

- [ ] **Step 4: Commit**

```powershell
git add prisma src/lib/db.ts
git commit -m "feat(db): prisma schema, initial migration, client singleton"
```

---

## Task 3: Seed script

**Files:**
- Create: `prisma/seed.ts`

- [ ] **Step 1: Write the seed**

`prisma/seed.ts`:
```ts
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2"; // if you fell back to bcryptjs in Task 1, change both
                              // `argon2.hash` calls below to `bcrypt.hashSync(pw, 10)`
                              // and `import bcrypt from "bcryptjs"`.

const prisma = new PrismaClient();

async function main() {
  // wipe (dev only)
  await prisma.attemptAnswer.deleteMany();
  await prisma.examAttempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.facultyProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();

  const pwHash = await argon2.hash("password123");

  const admin = await prisma.user.create({
    data: { email: "admin@auditly.local", passwordHash: pwHash, role: "ADMIN" },
  });

  const facultyUser = await prisma.user.create({
    data: {
      email: "faculty@auditly.local",
      passwordHash: pwHash,
      role: "FACULTY",
      faculty: {
        create: {
          firstName: "Maria",
          lastName: "Santos",
          employeeId: "EMP-0001",
        },
      },
    },
    include: { faculty: true },
  });

  const year = await prisma.academicYear.create({
    data: {
      label: "2025-2026",
      startsOn: new Date("2025-08-01"),
      endsOn: new Date("2026-05-31"),
      isActive: true,
    },
  });

  const klass = await prisma.class.create({
    data: {
      name: "BSA 4-A Qualifying Exam",
      code: "BSA-4A-QE",
      facultyId: facultyUser.faculty!.id,
      academicYearId: year.id,
    },
  });

  const students = [
    { firstName: "Juan",     lastName: "Dela Cruz", studentNumber: "2022-00001", yearLevel: 4, email: "juan@auditly.local" },
    { firstName: "Liza",     lastName: "Reyes",     studentNumber: "2022-00002", yearLevel: 4, email: "liza@auditly.local" },
    { firstName: "Andres",   lastName: "Bonifacio", studentNumber: "2022-00003", yearLevel: 4, email: "andres@auditly.local" },
  ];

  for (const s of students) {
    const u = await prisma.user.create({
      data: {
        email: s.email,
        passwordHash: pwHash,
        role: "STUDENT",
        student: {
          create: {
            firstName: s.firstName,
            lastName: s.lastName,
            studentNumber: s.studentNumber,
            yearLevel: s.yearLevel,
          },
        },
      },
      include: { student: true },
    });
    await prisma.classEnrollment.create({
      data: { classId: klass.id, studentId: u.student!.id },
    });
  }

  console.log("Seeded:");
  console.log("  admin@auditly.local / password123");
  console.log("  faculty@auditly.local / password123");
  console.log("  juan@auditly.local / password123 (and 2 more students)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
```

- [ ] **Step 2: Run the seed**

```powershell
npm run db:seed
```

Expected output ends with the three "Seeded:" lines.

- [ ] **Step 3: Commit**

```powershell
git add prisma/seed.ts
git commit -m "feat(db): seed admin, faculty, academic year, class, 3 students"
```

---

## Task 4: Auth library (hash, JWT, session, RBAC) — TDD

**Files:**
- Create: `src/lib/auth.ts`, `src/lib/session.ts`, `src/lib/rbac.ts`
- Create: `tests/auth.test.ts`

- [ ] **Step 1: Write failing tests for `lib/auth.ts`**

`tests/auth.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, signSessionToken, verifySessionToken } from "@/lib/auth";

describe("password hashing", () => {
  it("round-trips a password", async () => {
    const hash = await hashPassword("hunter2");
    expect(await verifyPassword("hunter2", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });
});

describe("session token", () => {
  it("signs and verifies", async () => {
    const token = await signSessionToken({ sub: "user-1", role: "FACULTY" });
    const payload = await verifySessionToken(token);
    expect(payload?.sub).toBe("user-1");
    expect(payload?.role).toBe("FACULTY");
  });

  it("returns null for a tampered token", async () => {
    const token = await signSessionToken({ sub: "user-1", role: "FACULTY" });
    expect(await verifySessionToken(token + "x")).toBeNull();
  });

  it("returns null for empty input", async () => {
    expect(await verifySessionToken("")).toBeNull();
    expect(await verifySessionToken(undefined)).toBeNull();
  });
});
```

- [ ] **Step 2: Run, verify fail**

```powershell
npm test -- tests/auth.test.ts
```
Expected: fails — module `@/lib/auth` not found.

- [ ] **Step 3: Implement `src/lib/auth.ts`**

```ts
import argon2 from "argon2"; // if bcryptjs fallback: see note at bottom
import { SignJWT, jwtVerify } from "jose";

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "dev-secret-please-rotate-in-prod-32ch"
);
const ALG = "HS256";
const TOKEN_TTL = "7d";

export type SessionPayload = { sub: string; role: "ADMIN" | "FACULTY" | "STUDENT" };

export async function hashPassword(pw: string): Promise<string> {
  return argon2.hash(pw);
}

export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, pw);
  } catch {
    return false;
  }
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return await new SignJWT({ sub: payload.sub, role: payload.role })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(SECRET);
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET, { algorithms: [ALG] });
    if (typeof payload.sub !== "string") return null;
    if (payload.role !== "ADMIN" && payload.role !== "FACULTY" && payload.role !== "STUDENT") return null;
    return { sub: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
```

**bcryptjs fallback (only if Task 1 Step 2b applied):** replace `import argon2 from "argon2";` with `import bcrypt from "bcryptjs";`, and:
```ts
export async function hashPassword(pw: string) { return bcrypt.hash(pw, 10); }
export async function verifyPassword(pw: string, hash: string) {
  try { return await bcrypt.compare(pw, hash); } catch { return false; }
}
```

- [ ] **Step 4: Run tests, verify pass**

```powershell
npm test -- tests/auth.test.ts
```
Expected: 4 passing.

- [ ] **Step 5: Implement `src/lib/session.ts`**

```ts
import { cookies } from "next/headers";
import { verifySessionToken } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const SESSION_COOKIE = "auditly_session";

export type CurrentUser = {
  id: string;
  email: string;
  role: "ADMIN" | "FACULTY" | "STUDENT";
  facultyId?: string;
  studentId?: string;
  firstName?: string;
  lastName?: string;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const u = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { faculty: true, student: true },
  });
  if (!u) return null;

  return {
    id: u.id,
    email: u.email,
    role: u.role,
    facultyId: u.faculty?.id,
    studentId: u.student?.id,
    firstName: u.faculty?.firstName ?? u.student?.firstName,
    lastName: u.faculty?.lastName ?? u.student?.lastName,
  };
}
```

- [ ] **Step 6: Implement `src/lib/rbac.ts`**

```ts
import { NextResponse } from "next/server";
import { getCurrentUser, CurrentUser } from "@/lib/session";

type Role = "ADMIN" | "FACULTY" | "STUDENT";

export async function requireRole(roles: Role[]): Promise<
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!roles.includes(user.role)) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { ok: true, user };
}

export function jsonError(message: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}
```

- [ ] **Step 7: Type-check**

```powershell
npx tsc --noEmit
```
Expected: no errors except possibly in `src/app/page.tsx` which already imports `getCurrentUser` (should now succeed) and any not-yet-written files this task doesn't touch — both should resolve.

- [ ] **Step 8: Commit**

```powershell
git add src/lib/auth.ts src/lib/session.ts src/lib/rbac.ts tests/auth.test.ts
git commit -m "feat(auth): password hashing, JWT session, RBAC helpers"
```

---

## Task 5: Auth API routes + middleware

**Files:**
- Create: `src/lib/validation/auth.ts`
- Create: `src/app/api/auth/login/route.ts`
- Create: `src/app/api/auth/logout/route.ts`
- Create: `src/app/api/auth/me/route.ts`
- Create: `src/middleware.ts`

- [ ] **Step 1: Login Zod schema**

`src/lib/validation/auth.ts`:
```ts
import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;
```

- [ ] **Step 2: Login route**

`src/app/api/auth/login/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword, signSessionToken } from "@/lib/auth";
import { loginSchema } from "@/lib/validation/auth";
import { SESSION_COOKIE } from "@/lib/session";

export const runtime = "nodejs"; // argon2 needs node runtime

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", issues: parsed.error.issues }, { status: 400 });
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { faculty: true, student: true },
  });
  if (!user) return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });

  const token = await signSessionToken({ sub: user.id, role: user.role });
  const res = NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.faculty?.firstName ?? user.student?.firstName ?? null,
      lastName: user.faculty?.lastName ?? user.student?.lastName ?? null,
    },
  });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
```

- [ ] **Step 3: Logout route**

`src/app/api/auth/logout/route.ts`:
```ts
import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
```

- [ ] **Step 4: Me route**

`src/app/api/auth/me/route.ts`:
```ts
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ user });
}
```

- [ ] **Step 5: Middleware (edge, uses only `jose`)**

`src/middleware.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";

const PROTECTED_UI = [/^\/faculty(\/|$)/, /^\/student(\/|$)/, /^\/admin(\/|$)/];
const PROTECTED_API = [/^\/api\/(classes|exams|attempts|academic-years)(\/|$)/];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const needsAuth =
    PROTECTED_UI.some((r) => r.test(pathname)) ||
    PROTECTED_API.some((r) => r.test(pathname));
  if (!needsAuth) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(token);
  if (payload) return NextResponse.next();

  if (PROTECTED_API.some((r) => r.test(pathname))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/faculty/:path*",
    "/student/:path*",
    "/admin/:path*",
    "/api/classes/:path*",
    "/api/exams/:path*",
    "/api/attempts/:path*",
    "/api/academic-years/:path*",
  ],
};
```

- [ ] **Step 6: Manual smoke**

```powershell
npm run dev
```

In a second shell:
```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/auth/login -ContentType "application/json" -Body '{"email":"faculty@auditly.local","password":"password123"}' -SessionVariable s
$s.Cookies.GetCookies("http://localhost:3000")
Invoke-RestMethod -Uri http://localhost:3000/api/auth/me -WebSession $s
```
Expected: first call returns `{ user: { ... role: "FACULTY" ... } }`; cookie listing shows `auditly_session`; `/me` returns the same user. Stop the dev server (Ctrl+C) before continuing.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/validation/auth.ts src/app/api/auth src/middleware.ts
git commit -m "feat(auth): login/logout/me API routes and route-protection middleware"
```

---

## Task 6: Login page + UI primitives

**Files:**
- Create: `src/components/ui/Button.tsx`, `src/components/ui/Input.tsx`, `src/components/ui/Label.tsx`, `src/components/ui/Card.tsx`
- Create: `src/app/(auth)/login/page.tsx`
- Create: `src/app/(auth)/login/LoginForm.tsx`

- [ ] **Step 1: UI primitives**

`src/components/ui/Button.tsx`:
```tsx
"use client";
import { ButtonHTMLAttributes, forwardRef } from "react";
import { clsx } from "clsx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

const variants: Record<Variant, string> = {
  primary: "bg-slate-900 text-white hover:bg-slate-800",
  secondary: "bg-white text-slate-900 border border-slate-300 hover:bg-slate-100",
  ghost: "bg-transparent text-slate-700 hover:bg-slate-100",
  danger: "bg-red-600 text-white hover:bg-red-700",
};
const sizes: Record<Size, string> = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-4 py-2 text-sm",
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { className, variant = "primary", size = "md", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      className={clsx(
        "rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    />
  );
});
```

`src/components/ui/Input.tsx`:
```tsx
"use client";
import { InputHTMLAttributes, forwardRef } from "react";
import { clsx } from "clsx";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={clsx(
          "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm",
          "focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent",
          className
        )}
        {...rest}
      />
    );
  }
);
```

`src/components/ui/Label.tsx`:
```tsx
import { LabelHTMLAttributes } from "react";
import { clsx } from "clsx";

export function Label({ className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={clsx("block text-sm font-medium text-slate-700 mb-1", className)} {...rest} />;
}
```

`src/components/ui/Card.tsx`:
```tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("rounded-lg border border-slate-200 bg-white shadow-sm", className)} {...rest} />;
}
export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("p-4 border-b border-slate-200", className)} {...rest} />;
}
export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("p-4", className)} {...rest} />;
}
```

- [ ] **Step 2: Login client form**

`src/app/(auth)/login/LoginForm.tsx`:
```tsx
"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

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
      setError(data.error ?? "Login failed");
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 3: Login server page**

`src/app/(auth)/login/page.tsx`:
```tsx
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="text-xl font-semibold">AUDITLY</h1>
          <p className="text-sm text-slate-500">Sign in to continue.</p>
        </CardHeader>
        <CardBody>
          <LoginForm />
          <p className="mt-4 text-xs text-slate-500">
            Try <code>faculty@auditly.local</code> / <code>password123</code>
          </p>
        </CardBody>
      </Card>
    </main>
  );
}
```

- [ ] **Step 4: Smoke**

```powershell
npm run dev
```

Open `http://localhost:3000`. Should redirect to `/login`. Log in as faculty. Page redirects to `/faculty` — which 404s. That's expected; Task 7 builds that page.

- [ ] **Step 5: Commit**

```powershell
git add src/components/ui src/app/(auth)
git commit -m "feat(ui): primitives + login page"
```

---

## Task 7: Faculty layout shell + stub pages

**Files:**
- Create: `src/app/(faculty)/faculty/layout.tsx`
- Create: `src/app/(faculty)/faculty/page.tsx` (will be replaced in Task 8; this is a placeholder so the redirect works)
- Create: `src/app/(student)/student/page.tsx` (stub)
- Create: `src/app/(admin)/admin/page.tsx` (stub)
- Create: `src/components/AppHeader.tsx`

- [ ] **Step 1: AppHeader (logout + identity)**

`src/components/AppHeader.tsx`:
```tsx
"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export function AppHeader({ name, role }: { name: string; role: string }) {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
        <div className="font-semibold">AUDITLY</div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-600">{name} ({role})</span>
          <Button variant="secondary" size="sm" onClick={logout}>Sign out</Button>
        </div>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: Faculty layout (role-gated server component)**

`src/app/(faculty)/faculty/layout.tsx`:
```tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppHeader } from "@/components/AppHeader";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "FACULTY") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <div className="min-h-screen">
      <AppHeader name={name} role="Faculty" />
      <main className="max-w-6xl mx-auto px-6 py-6">{children}</main>
    </div>
  );
}
```

- [ ] **Step 3: Placeholder faculty landing (replaced in Task 8)**

`src/app/(faculty)/faculty/page.tsx`:
```tsx
export default function FacultyHome() {
  return <p className="text-slate-600">Loading your classes…</p>;
}
```

- [ ] **Step 4: Student & admin stubs**

`src/app/(student)/student/page.tsx`:
```tsx
export default function StudentStub() {
  return (
    <main className="max-w-3xl mx-auto p-8">
      <h1 className="text-xl font-semibold">Student portal</h1>
      <p className="text-slate-600 mt-2">Coming in slice 2.</p>
    </main>
  );
}
```

`src/app/(admin)/admin/page.tsx`:
```tsx
export default function AdminStub() {
  return (
    <main className="max-w-3xl mx-auto p-8">
      <h1 className="text-xl font-semibold">Admin portal</h1>
      <p className="text-slate-600 mt-2">Coming in slice 2.</p>
    </main>
  );
}
```

- [ ] **Step 5: Smoke**

```powershell
npm run dev
```
Log in as faculty → lands on `/faculty` with header showing "Maria Santos (Faculty)" and a placeholder line.

- [ ] **Step 6: Commit**

```powershell
git add src/app src/components/AppHeader.tsx
git commit -m "feat(faculty): role-gated layout, header, student/admin stubs"
```

---

## Task 8: Academic years + Classes (API + UI list)

**Files:**
- Create: `src/lib/validation/class.ts`
- Create: `src/app/api/academic-years/route.ts`
- Create: `src/app/api/classes/route.ts`
- Create: `src/app/api/classes/[id]/route.ts`
- Replace: `src/app/(faculty)/faculty/page.tsx`
- Create: `src/app/(faculty)/faculty/NewClassForm.tsx`

- [ ] **Step 1: Zod**

`src/lib/validation/class.ts`:
```ts
import { z } from "zod";

export const createClassSchema = z.object({
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(40),
  academicYearId: z.string().cuid().optional(),
});
export type CreateClassInput = z.infer<typeof createClassSchema>;
```

- [ ] **Step 2: Academic years API**

`src/app/api/academic-years/route.ts`:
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

- [ ] **Step 3: Classes list + create**

`src/app/api/classes/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { createClassSchema } from "@/lib/validation/class";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const classes = await prisma.class.findMany({
    where: { facultyId: auth.user.facultyId },
    include: { academicYear: true, _count: { select: { enrollments: true, exams: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ classes });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const parsed = createClassSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  let academicYearId = parsed.data.academicYearId;
  if (!academicYearId) {
    const active = await prisma.academicYear.findFirst({ where: { isActive: true } });
    if (!active) return jsonError("No active academic year", 409);
    academicYearId = active.id;
  }

  const klass = await prisma.class.create({
    data: {
      name: parsed.data.name,
      code: parsed.data.code,
      facultyId: auth.user.facultyId!,
      academicYearId,
    },
  });
  return NextResponse.json({ class: klass }, { status: 201 });
}
```

- [ ] **Step 4: Class detail API**

`src/app/api/classes/[id]/route.ts`:
```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const klass = await prisma.class.findUnique({
    where: { id: params.id },
    include: {
      academicYear: true,
      enrollments: { include: { student: { include: { user: true } } } },
      exams: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  return NextResponse.json({ class: klass });
}
```

- [ ] **Step 5: Faculty landing page (server component)**

Replace `src/app/(faculty)/faculty/page.tsx`:
```tsx
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { NewClassForm } from "./NewClassForm";

export default async function FacultyHome() {
  const user = (await getCurrentUser())!;
  const classes = await prisma.class.findMany({
    where: { facultyId: user.facultyId },
    include: { academicYear: true, _count: { select: { enrollments: true, exams: true } } },
    orderBy: { createdAt: "desc" },
  });
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <h1 className="text-2xl font-semibold">My classes</h1>
      </div>

      <Card>
        <CardHeader><h2 className="font-medium">New class</h2></CardHeader>
        <CardBody><NewClassForm years={years.map((y) => ({ id: y.id, label: y.label }))} /></CardBody>
      </Card>

      {classes.length === 0 ? (
        <p className="text-slate-600">No classes yet. Create one above.</p>
      ) : (
        <ul className="grid sm:grid-cols-2 gap-4">
          {classes.map((c) => (
            <li key={c.id}>
              <Link href={`/faculty/classes/${c.id}`}>
                <Card className="hover:shadow-md transition-shadow">
                  <CardBody>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-sm text-slate-500">{c.code} · {c.academicYear.label}</div>
                    <div className="text-xs text-slate-500 mt-2">
                      {c._count.enrollments} students · {c._count.exams} exams
                    </div>
                  </CardBody>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 6: New class form (client)**

`src/app/(faculty)/faculty/NewClassForm.tsx`:
```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

type Year = { id: string; label: string };

export function NewClassForm({ years }: { years: Year[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [yearId, setYearId] = useState(years[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/classes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, code, academicYearId: yearId || undefined }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    setName(""); setCode("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid sm:grid-cols-4 gap-3 items-end">
      <div className="sm:col-span-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div>
        <Label htmlFor="code">Code</Label>
        <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} required />
      </div>
      <div>
        <Label htmlFor="year">Academic year</Label>
        <select id="year" value={yearId} onChange={(e) => setYearId(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white">
          {years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
        </select>
      </div>
      <div className="sm:col-span-4 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Create class"}</Button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
```

- [ ] **Step 7: Smoke**

`npm run dev`. Log in as faculty → see seeded class "BSA 4-A Qualifying Exam" with "3 students · 0 exams". Create a second class via the form — it appears.

- [ ] **Step 8: Commit**

```powershell
git add src/lib/validation/class.ts src/app/api/academic-years src/app/api/classes src/app/(faculty)
git commit -m "feat(classes): academic-years + classes API and faculty landing page"
```

---

## Task 9: Students-in-class (API + UI)

**Files:**
- Create: `src/lib/validation/student.ts`
- Create: `src/app/api/classes/[id]/students/route.ts`
- Create: `src/app/(faculty)/faculty/classes/[classId]/page.tsx`
- Create: `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx`
- Create: `src/components/ui/Table.tsx`

- [ ] **Step 1: Zod**

`src/lib/validation/student.ts`:
```ts
import { z } from "zod";

export const addStudentSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  studentNumber: z.string().min(1).max(40),
  yearLevel: z.coerce.number().int().min(1).max(6),
  email: z.string().email().max(200),
  password: z.string().min(6).max(200),
});
export type AddStudentInput = z.infer<typeof addStudentSchema>;
```

- [ ] **Step 2: Student-in-class create endpoint**

`src/app/api/classes/[id]/students/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { addStudentSchema } from "@/lib/validation/student";
import { hashPassword } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = addStudentSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  const d = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: d.email,
          passwordHash: await hashPassword(d.password),
          role: "STUDENT",
          student: {
            create: {
              firstName: d.firstName,
              lastName: d.lastName,
              studentNumber: d.studentNumber,
              yearLevel: d.yearLevel,
            },
          },
        },
        include: { student: true },
      });
      await tx.classEnrollment.create({
        data: { classId: klass.id, studentId: user.student!.id },
      });
      return user;
    });
    return NextResponse.json({ studentId: result.student!.id }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return jsonError("Email or student number already exists", 409);
    }
    throw e;
  }
}
```

- [ ] **Step 3: Table primitive**

`src/components/ui/Table.tsx`:
```tsx
import { HTMLAttributes, TableHTMLAttributes, ThHTMLAttributes, TdHTMLAttributes } from "react";
import { clsx } from "clsx";

export function Table({ className, ...rest }: TableHTMLAttributes<HTMLTableElement>) {
  return <table className={clsx("min-w-full divide-y divide-slate-200", className)} {...rest} />;
}
export function THead(p: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={clsx("bg-slate-50", p.className)} {...p} />;
}
export function TBody(p: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={clsx("divide-y divide-slate-100 bg-white", p.className)} {...p} />;
}
export function TR(p: HTMLAttributes<HTMLTableRowElement>) { return <tr {...p} />; }
export function TH({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={clsx("px-3 py-2 text-left text-xs font-medium text-slate-500 uppercase tracking-wide", className)} {...rest} />;
}
export function TD({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={clsx("px-3 py-2 text-sm text-slate-900", className)} {...rest} />;
}
```

- [ ] **Step 4: Class detail page**

`src/app/(faculty)/faculty/classes/[classId]/page.tsx`:
```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { AddStudentForm } from "./AddStudentForm";

export default async function ClassDetail({ params }: { params: { classId: string } }) {
  const user = (await getCurrentUser())!;
  const klass = await prisma.class.findUnique({
    where: { id: params.classId },
    include: {
      academicYear: true,
      enrollments: { include: { student: { include: { user: true } } } },
      exams: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!klass) notFound();
  if (klass.facultyId !== user.facultyId) redirect("/faculty");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/faculty" className="text-sm text-slate-500 hover:underline">← Back to classes</Link>
        <h1 className="text-2xl font-semibold mt-1">{klass.name}</h1>
        <p className="text-sm text-slate-500">{klass.code} · {klass.academicYear.label}</p>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Students ({klass.enrollments.length})</h2>
        </CardHeader>
        <CardBody className="space-y-4">
          <AddStudentForm classId={klass.id} />
          {klass.enrollments.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Student #</TH><TH>Name</TH><TH>Year</TH><TH>Email</TH>
                  </TR>
                </THead>
                <TBody>
                  {klass.enrollments.map((e) => (
                    <TR key={e.studentId}>
                      <TD>{e.student.studentNumber}</TD>
                      <TD>{e.student.lastName}, {e.student.firstName}</TD>
                      <TD>{e.student.yearLevel}</TD>
                      <TD>{e.student.user.email}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Exams ({klass.exams.length})</h2>
          <Link href={`/faculty/classes/${klass.id}/new-exam`}>
            <Button size="sm">New exam</Button>
          </Link>
        </CardHeader>
        <CardBody>
          {klass.exams.length === 0 ? (
            <p className="text-sm text-slate-500">No exams yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {klass.exams.map((ex) => (
                <li key={ex.id} className="py-2 flex items-center justify-between">
                  <div>
                    <Link href={`/faculty/exams/${ex.id}`} className="font-medium hover:underline">{ex.title}</Link>
                    <div className="text-xs text-slate-500">{ex.totalItems} items · pass at {ex.passingPercent}% · {ex.status}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
```

- [ ] **Step 5: Add-student form (client)**

`src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx`:
```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function AddStudentForm({ classId }: { classId: string }) {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: "", lastName: "", studentNumber: "",
    yearLevel: "4", email: "", password: "password123",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function set(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch(`/api/classes/${classId}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    setForm({ ...form, firstName: "", lastName: "", studentNumber: "", email: "" });
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid sm:grid-cols-6 gap-3 items-end">
      <div>
        <Label htmlFor="sn">Student #</Label>
        <Input id="sn" value={form.studentNumber} onChange={set("studentNumber")} required />
      </div>
      <div>
        <Label htmlFor="fn">First name</Label>
        <Input id="fn" value={form.firstName} onChange={set("firstName")} required />
      </div>
      <div>
        <Label htmlFor="ln">Last name</Label>
        <Input id="ln" value={form.lastName} onChange={set("lastName")} required />
      </div>
      <div>
        <Label htmlFor="yl">Year</Label>
        <Input id="yl" type="number" min={1} max={6} value={form.yearLevel} onChange={set("yearLevel")} required />
      </div>
      <div>
        <Label htmlFor="em">Email</Label>
        <Input id="em" type="email" value={form.email} onChange={set("email")} required />
      </div>
      <div>
        <Label htmlFor="pw">Password</Label>
        <Input id="pw" type="text" value={form.password} onChange={set("password")} required />
      </div>
      <div className="sm:col-span-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add student"}</Button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
```

- [ ] **Step 6: Smoke**

Log in as faculty, click into "BSA 4-A Qualifying Exam", see 3 seeded students. Add a new student via the form — table updates.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/validation/student.ts src/app/api/classes/[id]/students src/components/ui/Table.tsx src/app/(faculty)/faculty/classes
git commit -m "feat(classes): student enrollment endpoint + class detail page"
```

---

## Task 10: Exams API + shell page

**Files:**
- Create: `src/lib/validation/exam.ts`
- Create: `src/app/api/exams/route.ts`
- Create: `src/app/api/exams/[id]/route.ts`
- Create: `src/app/(faculty)/faculty/classes/[classId]/new-exam/page.tsx`
- Create: `src/app/(faculty)/faculty/classes/[classId]/new-exam/NewExamForm.tsx`
- Create: `src/app/(faculty)/faculty/exams/[examId]/page.tsx`
- Create: `src/app/(faculty)/faculty/exams/[examId]/ExamHeader.tsx`

- [ ] **Step 1: Zod**

`src/lib/validation/exam.ts`:
```ts
import { z } from "zod";

export const createExamSchema = z.object({
  classId: z.string().cuid(),
  title: z.string().min(1).max(200),
  instructions: z.string().max(2000).optional(),
  passingPercent: z.coerce.number().int().min(1).max(100).optional(),
});

export const updateExamSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  instructions: z.string().max(2000).optional(),
  passingPercent: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),
});

export const choiceEnum = z.enum(["A", "B", "C", "D", "E"]);

export const bulkQuestionsSchema = z.object({
  questions: z.array(z.object({
    number: z.number().int().min(1).max(200),
    prompt: z.string().min(1).max(2000),
    choiceA: z.string().min(1).max(500),
    choiceB: z.string().min(1).max(500),
    choiceC: z.string().min(1).max(500),
    choiceD: z.string().min(1).max(500),
    choiceE: z.string().min(1).max(500),
    correctChoice: choiceEnum,
  })).min(1).max(200),
});
```

- [ ] **Step 2: Exams list/create**

`src/app/api/exams/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { createExamSchema } from "@/lib/validation/exam";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const classId = req.nextUrl.searchParams.get("classId");
  if (!classId) return jsonError("classId required", 400);
  const klass = await prisma.class.findUnique({ where: { id: classId } });
  if (!klass || klass.facultyId !== auth.user.facultyId) return jsonError("Not found", 404);
  const exams = await prisma.exam.findMany({
    where: { classId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ exams });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const parsed = createExamSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const klass = await prisma.class.findUnique({ where: { id: parsed.data.classId } });
  if (!klass || klass.facultyId !== auth.user.facultyId) return jsonError("Class not found", 404);

  const exam = await prisma.exam.create({
    data: {
      classId: parsed.data.classId,
      title: parsed.data.title,
      instructions: parsed.data.instructions ?? "",
      passingPercent: parsed.data.passingPercent ?? 75,
      totalItems: 75,
    },
  });
  return NextResponse.json({ exam }, { status: 201 });
}
```

- [ ] **Step 3: Exam detail + patch**

`src/app/api/exams/[id]/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { updateExamSchema } from "@/lib/validation/exam";

export const runtime = "nodejs";

async function loadAndAuthorize(examId: string, facultyId: string | undefined) {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: { class: true },
  });
  if (!exam) return { error: jsonError("Exam not found", 404) };
  if (exam.class.facultyId !== facultyId) return { error: jsonError("Forbidden", 403) };
  return { exam };
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const loaded = await loadAndAuthorize(params.id, auth.user.facultyId);
  if ("error" in loaded) return loaded.error;
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { questions: { orderBy: { number: "asc" } }, class: true },
  });
  return NextResponse.json({ exam });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const loaded = await loadAndAuthorize(params.id, auth.user.facultyId);
  if ("error" in loaded) return loaded.error;
  const body = await req.json().catch(() => null);
  const parsed = updateExamSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  const exam = await prisma.exam.update({
    where: { id: params.id },
    data: parsed.data,
  });
  return NextResponse.json({ exam });
}
```

- [ ] **Step 4: New-exam page + form**

`src/app/(faculty)/faculty/classes/[classId]/new-exam/page.tsx`:
```tsx
import { NewExamForm } from "./NewExamForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import Link from "next/link";

export default function NewExamPage({ params }: { params: { classId: string } }) {
  return (
    <div className="max-w-xl">
      <Link href={`/faculty/classes/${params.classId}`} className="text-sm text-slate-500 hover:underline">← Back to class</Link>
      <Card className="mt-3">
        <CardHeader><h1 className="text-lg font-semibold">New exam</h1></CardHeader>
        <CardBody><NewExamForm classId={params.classId} /></CardBody>
      </Card>
    </div>
  );
}
```

`src/app/(faculty)/faculty/classes/[classId]/new-exam/NewExamForm.tsx`:
```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function NewExamForm({ classId }: { classId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("Qualifying Exam");
  const [instructions, setInstructions] = useState("");
  const [pp, setPp] = useState("75");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/exams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId, title, instructions, passingPercent: Number(pp) }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    const { exam } = await res.json();
    router.push(`/faculty/exams/${exam.id}`);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <Label htmlFor="title">Title</Label>
        <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div>
        <Label htmlFor="instructions">Instructions (optional)</Label>
        <textarea id="instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      </div>
      <div>
        <Label htmlFor="pp">Passing percent</Label>
        <Input id="pp" type="number" min={1} max={100} value={pp} onChange={(e) => setPp(e.target.value)} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create exam"}</Button>
    </form>
  );
}
```

- [ ] **Step 5: Exam detail shell (tabs: Questions | Roster)**

`src/app/(faculty)/faculty/exams/[examId]/ExamHeader.tsx`:
```tsx
"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export function ExamHeader({ examId, status }: { examId: string; status: "DRAFT" | "PUBLISHED" | "CLOSED" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  async function setStatus(next: typeof status) {
    setErr(null);
    const res = await fetch(`/api/exams/${examId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErr(d.error ?? "Failed");
      return;
    }
    start(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-3">
      <span className={`text-xs px-2 py-1 rounded-full ${
        status === "DRAFT" ? "bg-slate-200" :
        status === "PUBLISHED" ? "bg-green-100 text-green-800" :
        "bg-slate-300"}`}>{status}</span>
      {status === "DRAFT" && <Button size="sm" onClick={() => setStatus("PUBLISHED")} disabled={pending}>Publish</Button>}
      {status === "PUBLISHED" && <Button size="sm" variant="secondary" onClick={() => setStatus("CLOSED")} disabled={pending}>Close</Button>}
      {err && <span className="text-sm text-red-600">{err}</span>}
    </div>
  );
}
```

`src/app/(faculty)/faculty/exams/[examId]/page.tsx`:
```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ExamHeader } from "./ExamHeader";

export default async function ExamPage({
  params, searchParams,
}: {
  params: { examId: string };
  searchParams: { tab?: string };
}) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: { class: true, questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const tab = searchParams.tab ?? "questions";

  return (
    <div className="space-y-4">
      <Link href={`/faculty/classes/${exam.classId}`} className="text-sm text-slate-500 hover:underline">← {exam.class.name}</Link>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{exam.title}</h1>
          <p className="text-sm text-slate-500">{exam.totalItems} items · pass at {exam.passingPercent}%</p>
        </div>
        <ExamHeader examId={exam.id} status={exam.status} />
      </div>

      <nav className="border-b border-slate-200 flex gap-4 text-sm">
        <Link href={`/faculty/exams/${exam.id}?tab=questions`}
          className={`pb-2 -mb-px ${tab === "questions" ? "border-b-2 border-slate-900 font-medium" : "text-slate-500"}`}>
          Questions ({exam.questions.length}/{exam.totalItems})
        </Link>
        <Link href={`/faculty/exams/${exam.id}?tab=roster`}
          className={`pb-2 -mb-px ${tab === "roster" ? "border-b-2 border-slate-900 font-medium" : "text-slate-500"}`}>
          Roster & answers
        </Link>
        <Link href={`/faculty/exams/${exam.id}/results`} className="pb-2 -mb-px text-slate-500">Results</Link>
      </nav>

      {tab === "questions" && (
        <Card>
          <CardHeader><h2 className="font-medium">Questions editor</h2></CardHeader>
          <CardBody>
            <p className="text-sm text-slate-500">Question editor lives at <Link className="underline" href={`/faculty/exams/${exam.id}/questions`}>this page</Link>.</p>
          </CardBody>
        </Card>
      )}

      {tab === "roster" && (
        <Card>
          <CardHeader><h2 className="font-medium">Roster</h2></CardHeader>
          <CardBody>
            <p className="text-sm text-slate-500">Roster + answer entry lives at <Link className="underline" href={`/faculty/exams/${exam.id}/roster`}>this page</Link>.</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Smoke**

Log in as faculty → class detail → "New exam" → create. Lands on exam page. Status badge "DRAFT", "Publish" button works.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/validation/exam.ts src/app/api/exams src/app/(faculty)/faculty/classes/[classId]/new-exam src/app/(faculty)/faculty/exams
git commit -m "feat(exams): exam create/patch API + new-exam form + exam shell with tabs"
```

---

## Task 11: Questions bulk editor (API + UI)

**Files:**
- Create: `src/app/api/exams/[id]/questions/route.ts`
- Create: `src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx`
- Create: `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

- [ ] **Step 1: Bulk-upsert questions endpoint**

`src/app/api/exams/[id]/questions/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { bulkQuestionsSchema } from "@/lib/validation/exam";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status !== "DRAFT") return jsonError("Cannot edit questions after publish", 409);

  const body = await req.json().catch(() => null);
  const parsed = bulkQuestionsSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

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
      })),
    }),
  ]);

  return NextResponse.json({ ok: true, count: parsed.data.questions.length });
}
```

- [ ] **Step 2: Editor page (server) loads existing questions**

`src/app/(faculty)/faculty/exams/[examId]/questions/page.tsx`:
```tsx
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { QuestionsEditor } from "./QuestionsEditor";

export default async function QuestionsPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: { class: true, questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${exam.id}`} className="text-sm text-slate-500 hover:underline">← {exam.title}</Link>
      <h1 className="text-xl font-semibold">Questions — {exam.title}</h1>
      <p className="text-sm text-slate-500">{exam.totalItems} items. {exam.status === "DRAFT" ? "Editable." : "Read-only (exam not in DRAFT)."}</p>
      <QuestionsEditor
        examId={exam.id}
        readOnly={exam.status !== "DRAFT"}
        totalItems={exam.totalItems}
        initial={exam.questions.map((q) => ({
          number: q.number, prompt: q.prompt,
          choiceA: q.choiceA, choiceB: q.choiceB, choiceC: q.choiceC, choiceD: q.choiceD, choiceE: q.choiceE,
          correctChoice: q.correctChoice as "A"|"B"|"C"|"D"|"E",
        }))}
      />
    </div>
  );
}
```

- [ ] **Step 3: Editor client (75 rows, paginated by 25)**

`src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`:
```tsx
"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type Q = {
  number: number;
  prompt: string;
  choiceA: string; choiceB: string; choiceC: string; choiceD: string; choiceE: string;
  correctChoice: "A"|"B"|"C"|"D"|"E";
};

function blankQuestion(n: number): Q {
  return { number: n, prompt: "", choiceA: "", choiceB: "", choiceC: "", choiceD: "", choiceE: "", correctChoice: "A" };
}

export function QuestionsEditor({
  examId, readOnly, totalItems, initial,
}: { examId: string; readOnly: boolean; totalItems: number; initial: Q[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Q[]>(() => {
    const byNum = new Map(initial.map((q) => [q.number, q]));
    return Array.from({ length: totalItems }, (_, i) => byNum.get(i + 1) ?? blankQuestion(i + 1));
  });
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const PAGE_SIZE = 25;
  const pageCount = Math.ceil(totalItems / PAGE_SIZE);
  const pageRows = useMemo(
    () => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [rows, page]
  );

  function update(idx: number, patch: Partial<Q>) {
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function save() {
    setError(null);
    for (const r of rows) {
      if (!r.prompt.trim() || !r.choiceA.trim() || !r.choiceB.trim() || !r.choiceC.trim() || !r.choiceD.trim() || !r.choiceE.trim()) {
        setError(`Question ${r.number} is incomplete.`);
        return;
      }
    }
    setPending(true);
    const res = await fetch(`/api/exams/${examId}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions: rows }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span>Page</span>
          {Array.from({ length: pageCount }, (_, i) => (
            <Button key={i} size="sm" variant={i === page ? "primary" : "secondary"} onClick={() => setPage(i)}>
              {i * PAGE_SIZE + 1}–{Math.min((i + 1) * PAGE_SIZE, totalItems)}
            </Button>
          ))}
        </div>
        {!readOnly && (
          <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save all questions"}</Button>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        {pageRows.map((q) => {
          const idx = (q.number - 1);
          return (
            <div key={q.number} className="rounded-md border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-3 mb-2">
                <span className="font-medium w-10">#{q.number}</span>
                <Input value={q.prompt} placeholder="Question prompt"
                  disabled={readOnly}
                  onChange={(e) => update(idx, { prompt: e.target.value })} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {(["A","B","C","D","E"] as const).map((c) => (
                  <label key={c} className="flex items-center gap-2 text-sm">
                    <input type="radio" name={`q-${q.number}-correct`} checked={q.correctChoice === c}
                      disabled={readOnly}
                      onChange={() => update(idx, { correctChoice: c })} />
                    <span className="w-4">{c}</span>
                    <Input value={(q as any)[`choice${c}`]} placeholder={`Choice ${c}`}
                      disabled={readOnly}
                      onChange={(e) => update(idx, { [`choice${c}`]: e.target.value } as Partial<Q>)} />
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Smoke**

Open an exam, click Questions tab → "this page". Fill question 1 (prompt + 5 choices, mark B). Switch page button to view 26–50 etc. Click "Save all questions" — should error on incomplete rows. Quick fix: open the dev-only seed extension below in Step 5 to seed a full 75-row dummy.

- [ ] **Step 5: Optional — add a quick "fill placeholders" button (dev only)**

In `QuestionsEditor.tsx`, just above the `<Button onClick={save}>` line, add:
```tsx
{!readOnly && process.env.NODE_ENV !== "production" && (
  <Button variant="ghost" size="sm" onClick={() => {
    setRows((rs) => rs.map((r) => ({
      ...r,
      prompt: r.prompt || `Sample question ${r.number}`,
      choiceA: r.choiceA || "Option A",
      choiceB: r.choiceB || "Option B",
      choiceC: r.choiceC || "Option C",
      choiceD: r.choiceD || "Option D",
      choiceE: r.choiceE || "Option E",
    })));
  }}>Fill blanks (dev)</Button>
)}
```

Re-smoke: click "Fill blanks (dev)" → save all → success toast (success = no error). Page reloads, values persist on reload.

- [ ] **Step 6: Commit**

```powershell
git add src/app/api/exams/[id]/questions src/app/(faculty)/faculty/exams/[examId]/questions
git commit -m "feat(exams): bulk question upsert API + 75-row paginated editor"
```

---

## Task 12: Attempts — create + answer-entry grid + answers PUT

**Files:**
- Create: `src/lib/validation/attempt.ts`
- Create: `src/app/api/exams/[id]/attempts/route.ts`
- Create: `src/app/api/attempts/[id]/answers/route.ts`
- Create: `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx`
- Create: `src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`
- Create: `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`
- Create: `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx`

- [ ] **Step 1: Zod**

`src/lib/validation/attempt.ts`:
```ts
import { z } from "zod";

export const createAttemptSchema = z.object({
  studentId: z.string().cuid(),
});

export const putAnswersSchema = z.object({
  answers: z.array(z.object({
    questionId: z.string().cuid(),
    chosen: z.enum(["A","B","C","D","E"]).nullable(),
  })).min(1).max(200),
});
```

- [ ] **Step 2: Create attempt endpoint**

`src/app/api/exams/[id]/attempts/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { createAttemptSchema } from "@/lib/validation/attempt";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const parsed = createAttemptSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: { include: { enrollments: true } }, questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.status === "DRAFT") return jsonError("Exam must be PUBLISHED before entering answers", 409);
  if (exam.questions.length !== exam.totalItems) return jsonError("Exam questions incomplete", 409);

  const enrolled = exam.class.enrollments.some((e) => e.studentId === parsed.data.studentId);
  if (!enrolled) return jsonError("Student not enrolled in this class", 409);

  try {
    const attempt = await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: parsed.data.studentId,
        answers: {
          create: exam.questions.map((q) => ({
            questionId: q.id,
            chosen: null,
            isCorrect: false,
          })),
        },
      },
    });
    return NextResponse.json({ attempt }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const existing = await prisma.examAttempt.findUnique({
        where: { examId_studentId: { examId: exam.id, studentId: parsed.data.studentId } },
      });
      return NextResponse.json({ attempt: existing }, { status: 200 });
    }
    throw e;
  }
}
```

- [ ] **Step 3: PUT answers endpoint**

`src/app/api/attempts/[id]/answers/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { putAnswersSchema } from "@/lib/validation/attempt";

export const runtime = "nodejs";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.id },
    include: { exam: { include: { class: true, questions: true } }, answers: true },
  });
  if (!attempt) return jsonError("Attempt not found", 404);
  if (attempt.exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (attempt.status === "SUBMITTED") return jsonError("Attempt already submitted", 409);

  const body = await req.json().catch(() => null);
  const parsed = putAnswersSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const validQ = new Set(attempt.exam.questions.map((q) => q.id));
  for (const a of parsed.data.answers) {
    if (!validQ.has(a.questionId)) return jsonError("Unknown questionId", 400);
  }

  await prisma.$transaction(
    parsed.data.answers.map((a) =>
      prisma.attemptAnswer.update({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: a.questionId } },
        data: { chosen: a.chosen },
      })
    )
  );
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 4: Roster page**

`src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx`:
```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { RosterTable } from "./RosterTable";

export default async function RosterPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: {
        include: {
          enrollments: { include: { student: { include: { user: true } } } },
        },
      },
      attempts: true,
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const attemptByStudent = new Map(exam.attempts.map((a) => [a.studentId, a]));
  const rows = exam.class.enrollments.map((e) => ({
    studentId: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
    attempt: attemptByStudent.get(e.student.id) ?? null,
  }));

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${exam.id}`} className="text-sm text-slate-500 hover:underline">← {exam.title}</Link>
      <h1 className="text-xl font-semibold">Roster & answer entry</h1>
      {exam.status === "DRAFT" && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
          Exam is still in DRAFT. Publish it before creating attempts.
        </p>
      )}
      <RosterTable examId={exam.id} examStatus={exam.status} rows={rows.map((r) => ({
        ...r,
        attempt: r.attempt ? {
          id: r.attempt.id,
          status: r.attempt.status,
          score: r.attempt.score,
          percent: r.attempt.percent,
          passed: r.attempt.passed,
        } : null,
      }))} />
    </div>
  );
}
```

- [ ] **Step 5: Roster client**

`src/app/(faculty)/faculty/exams/[examId]/roster/RosterTable.tsx`:
```tsx
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

type Row = {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  attempt: { id: string; status: "IN_PROGRESS"|"SUBMITTED"; score: number|null; percent: number|null; passed: boolean|null } | null;
};

export function RosterTable({ examId, examStatus, rows }: { examId: string; examStatus: "DRAFT"|"PUBLISHED"|"CLOSED"; rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function startAttempt(studentId: string) {
    setBusy(studentId); setErr(null);
    const res = await fetch(`/api/exams/${examId}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId }),
    });
    setBusy(null);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErr(d.error ?? "Failed");
      return;
    }
    const { attempt } = await res.json();
    router.push(`/faculty/attempts/${attempt.id}`);
  }

  return (
    <div className="space-y-2">
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="overflow-x-auto">
        <Table>
          <THead>
            <TR>
              <TH>Student #</TH><TH>Name</TH><TH>Status</TH><TH>Score</TH><TH>Action</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.studentId}>
                <TD>{r.studentNumber}</TD>
                <TD>{r.lastName}, {r.firstName}</TD>
                <TD>
                  {r.attempt
                    ? <span className={`text-xs px-2 py-0.5 rounded-full ${r.attempt.status === "SUBMITTED" ? "bg-green-100 text-green-800" : "bg-slate-200"}`}>{r.attempt.status}</span>
                    : <span className="text-xs text-slate-400">No attempt</span>}
                </TD>
                <TD>
                  {r.attempt?.status === "SUBMITTED"
                    ? <>{r.attempt.score}/{75} ({r.attempt.percent?.toFixed(1)}%) {r.attempt.passed ? <span className="text-green-700">PASS</span> : <span className="text-red-700">FAIL</span>}</>
                    : <span className="text-slate-400">—</span>}
                </TD>
                <TD>
                  {r.attempt
                    ? <Link href={`/faculty/attempts/${r.attempt.id}`}><Button size="sm" variant="secondary">{r.attempt.status === "SUBMITTED" ? "Review" : "Continue"}</Button></Link>
                    : <Button size="sm" disabled={examStatus !== "PUBLISHED" || busy === r.studentId} onClick={() => startAttempt(r.studentId)}>
                        {busy === r.studentId ? "Starting…" : "Enter answers"}
                      </Button>}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Attempt page server**

`src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`:
```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { AnswerGrid } from "./AnswerGrid";

export default async function AttemptPage({ params }: { params: { attemptId: string } }) {
  const user = (await getCurrentUser())!;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: true, questions: { orderBy: { number: "asc" } } } },
      student: true,
      answers: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const answerByQuestion = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const grid = attempt.exam.questions.map((q) => ({
    questionId: q.id,
    number: q.number,
    chosen: (answerByQuestion.get(q.id)?.chosen ?? null) as "A"|"B"|"C"|"D"|"E"|null,
  }));

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${attempt.examId}/roster`} className="text-sm text-slate-500 hover:underline">← Roster</Link>
      <div>
        <h1 className="text-xl font-semibold">{attempt.exam.title}</h1>
        <p className="text-sm text-slate-500">{attempt.student.studentNumber} · {attempt.student.lastName}, {attempt.student.firstName}</p>
      </div>
      <AnswerGrid
        attemptId={attempt.id}
        submitted={attempt.status === "SUBMITTED"}
        score={attempt.score}
        percent={attempt.percent}
        passed={attempt.passed}
        initial={grid}
      />
    </div>
  );
}
```

- [ ] **Step 7: Answer grid client**

`src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx`:
```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

type Cell = { questionId: string; number: number; chosen: "A"|"B"|"C"|"D"|"E"|null };

export function AnswerGrid({
  attemptId, submitted, score, percent, passed, initial,
}: {
  attemptId: string;
  submitted: boolean;
  score: number | null;
  percent: number | null;
  passed: boolean | null;
  initial: Cell[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Cell[]>(initial);
  const [pending, setPending] = useState<"save"|"submit"|null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  function pick(qid: string, c: Cell["chosen"]) {
    if (submitted) return;
    setRows((rs) => rs.map((r) => (r.questionId === qid ? { ...r, chosen: c } : r)));
  }

  async function saveDraft() {
    setPending("save"); setError(null);
    const res = await fetch(`/api/attempts/${attemptId}/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: rows.map((r) => ({ questionId: r.questionId, chosen: r.chosen })) }),
    });
    setPending(null);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Save failed");
      return;
    }
    setSavedAt(new Date().toLocaleTimeString());
  }

  async function submit() {
    if (!confirm("Submit this attempt? Scoring is final.")) return;
    setPending("submit"); setError(null);
    const put = await fetch(`/api/attempts/${attemptId}/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: rows.map((r) => ({ questionId: r.questionId, chosen: r.chosen })) }),
    });
    if (!put.ok) {
      const d = await put.json().catch(() => ({}));
      setError(d.error ?? "Save failed");
      setPending(null);
      return;
    }
    const sub = await fetch(`/api/attempts/${attemptId}/submit`, { method: "POST" });
    setPending(null);
    if (!sub.ok) {
      const d = await sub.json().catch(() => ({}));
      setError(d.error ?? "Submit failed");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {submitted && (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">Result</div>
          <div className="text-2xl font-semibold">
            {score} <span className="text-slate-400 text-lg">/ 75</span>
            <span className="ml-3 text-base font-normal">{percent?.toFixed(1)}%</span>
            <span className={`ml-3 text-base font-medium ${passed ? "text-green-700" : "text-red-700"}`}>
              {passed ? "PASSED" : "FAILED"}
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {rows.map((r) => (
          <div key={r.questionId} className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
            <span className="w-8 font-medium">#{r.number}</span>
            {(["A","B","C","D","E"] as const).map((c) => (
              <button
                key={c}
                type="button"
                disabled={submitted}
                onClick={() => pick(r.questionId, c)}
                className={`w-8 h-8 rounded-full border text-xs font-medium
                  ${r.chosen === c ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 text-slate-700 hover:bg-slate-100"}
                  disabled:opacity-60 disabled:cursor-not-allowed`}
              >{c}</button>
            ))}
            <button
              type="button"
              disabled={submitted}
              onClick={() => pick(r.questionId, null)}
              className="ml-1 text-xs text-slate-500 underline disabled:no-underline disabled:opacity-50"
            >clear</button>
          </div>
        ))}
      </div>

      {!submitted && (
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={saveDraft} disabled={pending !== null}>
            {pending === "save" ? "Saving…" : "Save draft"}
          </Button>
          <Button onClick={submit} disabled={pending !== null}>
            {pending === "submit" ? "Submitting…" : "Submit & score"}
          </Button>
          {savedAt && <span className="text-xs text-slate-500">Saved at {savedAt}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 8: Smoke (note: submit endpoint not built yet — Task 13)**

You can save a draft now; "Submit & score" will 404 on `/api/attempts/[id]/submit`. That's wired in the next task. Test only "Save draft" for now and confirm the bubbles persist on reload.

- [ ] **Step 9: Commit**

```powershell
git add src/lib/validation/attempt.ts src/app/api/exams/[id]/attempts src/app/api/attempts/[id]/answers src/app/(faculty)/faculty/exams/[examId]/roster src/app/(faculty)/faculty/attempts
git commit -m "feat(attempts): create attempt + answer-entry grid + answer save (no scoring yet)"
```

---

## Task 13: Scoring engine (TDD) + submit endpoint

**Files:**
- Create: `src/lib/scoring.ts`
- Create: `tests/scoring.test.ts`
- Create: `src/app/api/attempts/[id]/submit/route.ts`

- [ ] **Step 1: Failing tests for `lib/scoring.ts`**

`tests/scoring.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { score } from "@/lib/scoring";

const key = new Map([
  ["q1", "A"],
  ["q2", "B"],
  ["q3", "C"],
  ["q4", "D"],
] as const);

describe("score()", () => {
  it("all correct → 100%, passed", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "q2", chosen: "B" },
        { questionId: "q3", chosen: "C" },
        { questionId: "q4", chosen: "D" },
      ],
      key,
      75
    );
    expect(r.rawScore).toBe(4);
    expect(r.percent).toBe(100);
    expect(r.passed).toBe(true);
    expect(r.marked.every((m) => m.isCorrect)).toBe(true);
  });

  it("half correct, threshold 50 → passed", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" }, // ✓
        { questionId: "q2", chosen: "A" }, // ✗
        { questionId: "q3", chosen: "C" }, // ✓
        { questionId: "q4", chosen: "A" }, // ✗
      ],
      key,
      50
    );
    expect(r.rawScore).toBe(2);
    expect(r.percent).toBe(50);
    expect(r.passed).toBe(true);
  });

  it("threshold 75 with 50% correct → failed", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "q2", chosen: "A" },
        { questionId: "q3", chosen: "C" },
        { questionId: "q4", chosen: "A" },
      ],
      key,
      75
    );
    expect(r.passed).toBe(false);
  });

  it("null chosen counts as wrong", () => {
    const r = score(
      [
        { questionId: "q1", chosen: null },
        { questionId: "q2", chosen: "B" },
        { questionId: "q3", chosen: null },
        { questionId: "q4", chosen: null },
      ],
      key,
      75
    );
    expect(r.rawScore).toBe(1);
    expect(r.percent).toBe(25);
    expect(r.passed).toBe(false);
  });

  it("empty key → 0%, not passed", () => {
    const r = score([], new Map(), 75);
    expect(r.rawScore).toBe(0);
    expect(r.percent).toBe(0);
    expect(r.passed).toBe(false);
  });

  it("answer for unknown question is ignored, missing question is wrong", () => {
    const r = score(
      [
        { questionId: "q1", chosen: "A" },
        { questionId: "qX", chosen: "A" }, // not in key — ignored
        // q2..q4 missing entirely — count as wrong (0 correct)
      ],
      key,
      75
    );
    expect(r.rawScore).toBe(1);
    expect(r.percent).toBe(25);
  });
});
```

- [ ] **Step 2: Verify tests fail**

```powershell
npm test -- tests/scoring.test.ts
```
Expected: fails — module `@/lib/scoring` not found.

- [ ] **Step 3: Implement `src/lib/scoring.ts`**

```ts
export type Choice = "A" | "B" | "C" | "D" | "E";
export type Answer = { questionId: string; chosen: Choice | null };
export type ScoreResult = {
  rawScore: number;
  percent: number;
  passed: boolean;
  marked: Array<Answer & { isCorrect: boolean }>;
};

export function score(
  answers: Answer[],
  key: ReadonlyMap<string, Choice>,
  passingPercent: number
): ScoreResult {
  const total = key.size;
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  const marked: ScoreResult["marked"] = [];
  let correct = 0;
  for (const [qid, right] of key.entries()) {
    const a = byQ.get(qid);
    const chosen = a?.chosen ?? null;
    const isCorrect = chosen != null && chosen === right;
    if (isCorrect) correct++;
    marked.push({ questionId: qid, chosen, isCorrect });
  }
  const percent = total === 0 ? 0 : (correct / total) * 100;
  return { rawScore: correct, percent, passed: percent >= passingPercent, marked };
}
```

- [ ] **Step 4: Verify tests pass**

```powershell
npm test -- tests/scoring.test.ts
```
Expected: 6 passing.

- [ ] **Step 5: Submit endpoint**

`src/app/api/attempts/[id]/submit/route.ts`:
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
  ]);

  return NextResponse.json({
    attemptId: attempt.id,
    score: result.rawScore,
    percent: result.percent,
    passed: result.passed,
  });
}
```

- [ ] **Step 6: End-to-end smoke**

`npm run dev`. Log in as faculty → create class (or use seeded) → ensure 75 questions saved → publish exam → roster → "Enter answers" for a student → click some bubbles → "Submit & score". Result banner appears, status SUBMITTED, percent computed.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/scoring.ts tests/scoring.test.ts src/app/api/attempts/[id]/submit
git commit -m "feat(scoring): pure scoring fn (TDD) + submit endpoint with denormalized isCorrect"
```

---

## Task 14: Results view

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

- [ ] **Step 1: Server-rendered results table**

```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function ResultsPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: true,
      attempts: {
        include: { student: true },
        orderBy: [{ percent: "desc" }],
      },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const submitted = exam.attempts.filter((a) => a.status === "SUBMITTED");
  const passed = submitted.filter((a) => a.passed).length;
  const total = submitted.length;
  const avg = total > 0 ? submitted.reduce((s, a) => s + (a.percent ?? 0), 0) / total : 0;

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${exam.id}`} className="text-sm text-slate-500 hover:underline">← {exam.title}</Link>
      <h1 className="text-xl font-semibold">Results — {exam.title}</h1>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card><CardBody>
          <div className="text-sm text-slate-500">Submitted</div>
          <div className="text-2xl font-semibold">{total}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-sm text-slate-500">Pass rate</div>
          <div className="text-2xl font-semibold">{total ? Math.round((passed / total) * 100) : 0}%</div>
          <div className="text-xs text-slate-500">{passed} of {total}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-sm text-slate-500">Average</div>
          <div className="text-2xl font-semibold">{avg.toFixed(1)}%</div>
        </CardBody></Card>
      </div>

      <Card>
        <CardHeader><h2 className="font-medium">Submissions</h2></CardHeader>
        <CardBody>
          {submitted.length === 0 ? (
            <p className="text-sm text-slate-500">No submissions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Rank</TH><TH>Student #</TH><TH>Name</TH><TH>Score</TH><TH>%</TH><TH>Result</TH>
                  </TR>
                </THead>
                <TBody>
                  {submitted.map((a, i) => (
                    <TR key={a.id}>
                      <TD>{i + 1}</TD>
                      <TD>{a.student.studentNumber}</TD>
                      <TD>
                        <Link href={`/faculty/attempts/${a.id}`} className="hover:underline">
                          {a.student.lastName}, {a.student.firstName}
                        </Link>
                      </TD>
                      <TD>{a.score}/{exam.totalItems}</TD>
                      <TD>{a.percent?.toFixed(1)}%</TD>
                      <TD>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${a.passed ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                          {a.passed ? "PASS" : "FAIL"}
                        </span>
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

- [ ] **Step 2: Smoke**

After submitting at least one attempt in Task 13, navigate to the Results tab — should show submitted attempts ranked by percent with summary cards.

- [ ] **Step 3: Commit**

```powershell
git add src/app/(faculty)/faculty/exams/[examId]/results
git commit -m "feat(results): faculty results page with rank, pass rate, average"
```

---

## Task 15: API integration tests (golden path)

**Files:**
- Create: `tests/api/_helpers.ts`
- Create: `tests/api/golden-path.test.ts`

Approach: We import route handlers directly and call them with synthetic `NextRequest` objects. Each test file runs against an isolated SQLite file. We bypass HTTP entirely — faster and Windows-safe.

- [ ] **Step 1: Test helpers**

`tests/api/_helpers.ts`:
```ts
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";

export function withTempDb() {
  const file = path.resolve(process.cwd(), `tmp/test-${process.pid}-${Date.now()}.db`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const url = `file:${file.replace(/\\/g, "/")}`;
  process.env.DATABASE_URL = url;
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "ignore" });
  return {
    url,
    cleanup: () => {
      try { fs.unlinkSync(file); } catch {}
      try { fs.unlinkSync(file + "-journal"); } catch {}
    },
  };
}

export function freshPrisma() {
  return new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL! } } });
}

export function jsonReq(url: string, method: string, body?: unknown, cookie?: string): NextRequest {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(new URL(url, "http://localhost"), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function cookieFrom(res: Response): string {
  const set = res.headers.get("set-cookie");
  if (!set) return "";
  const m = set.match(/auditly_session=([^;]+)/);
  return m ? `auditly_session=${m[1]}` : "";
}
```

- [ ] **Step 2: Golden-path test**

`tests/api/golden-path.test.ts`:
```ts
import { describe, it, beforeAll, afterAll, expect } from "vitest";
import { withTempDb, freshPrisma, jsonReq, cookieFrom } from "./_helpers";
import { hashPassword } from "@/lib/auth";

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as classesPOST } from "@/app/api/classes/route";
import { GET as classesGET } from "@/app/api/classes/route";
import { POST as studentsPOST } from "@/app/api/classes/[id]/students/route";
import { POST as examsPOST } from "@/app/api/exams/route";
import { PATCH as examsPATCH } from "@/app/api/exams/[id]/route";
import { POST as questionsPOST } from "@/app/api/exams/[id]/questions/route";
import { POST as attemptsPOST } from "@/app/api/exams/[id]/attempts/route";
import { PUT as answersPUT } from "@/app/api/attempts/[id]/answers/route";
import { POST as submitPOST } from "@/app/api/attempts/[id]/submit/route";

const db = withTempDb();

let facultyCookie = "";
let classId = "";
let examId = "";
let studentId = "";
let questionIds: string[] = [];
let attemptId = "";

beforeAll(async () => {
  const prisma = freshPrisma();
  const pw = await hashPassword("password123");
  const year = await prisma.academicYear.create({
    data: { label: "2025-2026", startsOn: new Date(), endsOn: new Date(), isActive: true },
  });
  await prisma.user.create({
    data: {
      email: "f@test.local", passwordHash: pw, role: "FACULTY",
      faculty: { create: { firstName: "F", lastName: "Test", employeeId: "EMP-X" } },
    },
  });
  await prisma.$disconnect();
  // remember year on globalThis so test body can reach it
  (globalThis as any).__yearId = year.id;
});

afterAll(() => db.cleanup());

describe("golden path", () => {
  it("login → create class → add student → exam → questions → attempt → submit", async () => {
    const loginRes = await loginPOST(jsonReq("/api/auth/login", "POST", {
      email: "f@test.local", password: "password123",
    }));
    expect(loginRes.status).toBe(200);
    facultyCookie = cookieFrom(loginRes);
    expect(facultyCookie).not.toBe("");

    const classRes = await classesPOST(jsonReq("/api/classes", "POST", {
      name: "Test class", code: "T-1", academicYearId: (globalThis as any).__yearId,
    }, facultyCookie));
    expect(classRes.status).toBe(201);
    classId = (await classRes.json()).class.id;

    const studentRes = await studentsPOST(
      jsonReq(`/api/classes/${classId}/students`, "POST", {
        firstName: "Stu", lastName: "Dent", studentNumber: "S-001",
        yearLevel: 4, email: "s1@test.local", password: "password123",
      }, facultyCookie),
      { params: { id: classId } } as any
    );
    expect(studentRes.status).toBe(201);
    studentId = (await studentRes.json()).studentId;

    const examRes = await examsPOST(jsonReq("/api/exams", "POST", {
      classId, title: "QE", passingPercent: 75,
    }, facultyCookie));
    expect(examRes.status).toBe(201);
    examId = (await examRes.json()).exam.id;

    // Need 75 questions to match totalItems
    const questions = Array.from({ length: 75 }, (_, i) => ({
      number: i + 1,
      prompt: `Q${i + 1}`,
      choiceA: "A", choiceB: "B", choiceC: "C", choiceD: "D", choiceE: "E",
      correctChoice: "A" as const,
    }));
    const qRes = await questionsPOST(
      jsonReq(`/api/exams/${examId}/questions`, "POST", { questions }, facultyCookie),
      { params: { id: examId } } as any
    );
    expect(qRes.status).toBe(200);

    // Publish exam
    const pubRes = await examsPATCH(
      jsonReq(`/api/exams/${examId}`, "PATCH", { status: "PUBLISHED" }, facultyCookie),
      { params: { id: examId } } as any
    );
    expect(pubRes.status).toBe(200);

    const attRes = await attemptsPOST(
      jsonReq(`/api/exams/${examId}/attempts`, "POST", { studentId }, facultyCookie),
      { params: { id: examId } } as any
    );
    expect(attRes.status).toBe(201);
    attemptId = (await attRes.json()).attempt.id;

    // load questionIds via Prisma
    const prisma = freshPrisma();
    const qs = await prisma.question.findMany({ where: { examId }, orderBy: { number: "asc" } });
    questionIds = qs.map((q) => q.id);
    await prisma.$disconnect();

    // Answer: first 60 correct (A), last 15 wrong (B)
    const answers = questionIds.map((qid, i) => ({
      questionId: qid,
      chosen: (i < 60 ? "A" : "B") as "A" | "B",
    }));
    const ansRes = await answersPUT(
      jsonReq(`/api/attempts/${attemptId}/answers`, "PUT", { answers }, facultyCookie),
      { params: { id: attemptId } } as any
    );
    expect(ansRes.status).toBe(200);

    const subRes = await submitPOST(
      jsonReq(`/api/attempts/${attemptId}/submit`, "POST", undefined, facultyCookie),
      { params: { id: attemptId } } as any
    );
    expect(subRes.status).toBe(200);
    const body = await subRes.json();
    expect(body.score).toBe(60);
    expect(body.percent).toBeCloseTo(80, 4);
    expect(body.passed).toBe(true);
  });

  it("rejects unauthenticated access", async () => {
    const res = await classesGET();
    expect(res.status).toBe(401);
  });

  it("rejects wrong password", async () => {
    const res = await loginPOST(jsonReq("/api/auth/login", "POST", {
      email: "f@test.local", password: "WRONG",
    }));
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 3: Run the integration test**

```powershell
npm test -- tests/api/golden-path.test.ts
```
Expected: all 3 cases pass. If the migrate step fails on Windows because of path quoting, ensure `process.env.DATABASE_URL` uses forward slashes (the helper does this).

- [ ] **Step 4: Run the full test suite**

```powershell
npm test
```
Expected: scoring (6), auth (4), golden path (3) → 13 passing total.

- [ ] **Step 5: Commit**

```powershell
git add tests/api
git commit -m "test(api): golden-path integration test against temp SQLite"
```

---

## Task 16: README, .env hygiene, final smoke

**Files:**
- Create: `README.md`

- [ ] **Step 1: README**

```markdown
# AUDITLY

PUP Lopez BSA Qualifying Exam Checker — Slice 1: Auth + Faculty Exam Flow.

## Stack
Next.js 14, TypeScript, Tailwind, Prisma + SQLite (dev), JWT + argon2 auth.

## Setup

```powershell
npm install
copy .env.example .env       # then edit AUTH_SECRET to a 32+ char random string
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

Open http://localhost:3000.

### Seeded accounts (all use password `password123`)
- `admin@auditly.local` (ADMIN — portal is a stub in slice 1)
- `faculty@auditly.local` (FACULTY — full flow)
- `juan@auditly.local`, `liza@auditly.local`, `andres@auditly.local` (STUDENT — portal is a stub)

## Faculty flow (slice 1)
1. Sign in as `faculty@auditly.local`.
2. Open seeded class "BSA 4-A Qualifying Exam" or create a new one.
3. Add students if needed.
4. Create a new exam.
5. Open the Questions editor and fill 75 MCQ rows (use the dev "Fill blanks" button to populate fast).
6. Publish the exam.
7. Open Roster, click "Enter answers" for each student, mark their bubbles, submit.
8. Open Results to see ranked scores, pass rate, average.

## Scripts
- `npm run dev` — Next.js dev on :3000
- `npm run build && npm start` — production build
- `npm test` — vitest
- `npm run db:migrate` — Prisma dev migration
- `npm run db:seed` — re-seed
- `npm run db:reset` — wipe + remigrate + reseed
- `npm run db:studio` — Prisma Studio GUI

## Switching to Postgres
Change the provider in `prisma/schema.prisma`:
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```
Set `DATABASE_URL="postgresql://..."` in `.env`, then `npx prisma migrate dev --name init`.

## Roadmap (later slices)
- Slice 2: student portal, admin academic-year and faculty management
- Slice 3: analytics dashboards, CSV/PDF/Excel exports
- Slice 4: notifications
- Slice 5: OCR/OMR scan-sheet upload
- Slice 6: AI insights (optional)
```

- [ ] **Step 2: Confirm `.env` is gitignored and `.env.example` is committed**

```powershell
git status
```
Expected: `.env` not listed; `.env.example` and `README.md` shown as new/untracked.

- [ ] **Step 3: Final smoke walkthrough**

```powershell
npm run db:reset
npm run dev
```
In the browser, follow the README's faculty flow end-to-end with the seeded faculty user. Verify: questions save, exam publishes, attempt creates, answers save, submit scores, results page reflects.

- [ ] **Step 4: Commit**

```powershell
git add README.md
git commit -m "docs: README with setup, faculty flow, scripts, roadmap"
```

---

## Self-review checklist (run before declaring slice 1 done)

- [ ] `npm test` is green (13 passing).
- [ ] `npx tsc --noEmit` is clean.
- [ ] `npm run build` succeeds.
- [ ] `npm run db:reset && npm run dev` and a manual run through the faculty flow lands on a Results page with a non-null score.
- [ ] No `.env` in `git log`.
- [ ] All commits present (one per task at minimum).

---

## Spec coverage summary (cross-check vs `2026-05-20-auditly-slice1-design.md`)

| Spec section | Task(s) |
|---|---|
| §4 Architecture (Next.js 14 + Prisma + SQLite + Tailwind + vitest) | 1, 2 |
| §5 Data model (User…Notification) | 2 |
| §6 Auth & RBAC | 4, 5 |
| §7 API surface | 5, 8, 9, 10, 11, 12, 13 |
| §8 Scoring engine | 13 |
| §9 UI surface | 6, 7, 8, 9, 10, 11, 12, 14 |
| §10 Folder structure | all (files placed per spec) |
| §11 Forward-prep (no work, schema only) | 2 |
| §12 Testing strategy | 4, 13, 15 |
| §13 Tech-stack pinning | 1 |
| §14 Build order | 1 → 16 (this plan's tasks mirror the order) |
| §15 Risks (argon2 fallback) | 1 Step 2b, 4 Step 3 note |
| §16 Open items (later slices) | not in scope |

All spec sections are addressed by at least one task. No `TBD`, `TODO`, or hand-wave steps remain.
