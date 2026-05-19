# AUDITLY — Slice 1: Auth + Faculty Exam Flow

**Date:** 2026-05-20
**Status:** Approved for implementation planning
**Project:** AUDITLY — Web-Based Qualifying Exam Checker with Individual Assessment for BS Accountancy Students, PUP Lopez Campus

---

## 1. Context

AUDITLY is a multi-phase academic assessment platform. The full product covers faculty, student, and admin portals, analytics, exports, notifications, and (future) OCR/OMR/AI extensions. This spec covers **Slice 1 only** — the minimum end-to-end path that makes the product usable and demonstrable: a faculty member can create a class, add students, create a 75-item multiple-choice exam, enter each student's answers from a paper sheet, and view auto-scored pass/fail results.

Later slices add the student portal, admin portal, analytics, exports, notifications, and the OCR/OMR/AI pipeline. The schema and folder structure in this slice are deliberately designed so later slices add, not refactor.

## 2. Goals

- Faculty can run the full create-class → enter-answers → see-results loop without any other portal being built.
- Auth and RBAC are production-shaped from day one (no "temporary" auth that needs to be replaced).
- Scoring is a pure, fully unit-tested function.
- `npm install && npm run dev` produces a working app on `http://localhost:3000` on Windows with no extra prerequisites (no Docker, no Postgres install).
- The forward-prep schema makes OMR / OCR / analytics drop-in additions, not migrations.

## 3. Non-goals (slice 1)

- Student portal UI (route exists, page is a stub)
- Admin portal UI (route exists, page is a stub)
- Analytics, charts, dashboards
- Exports (PDF / CSV / Excel)
- Notifications (table exists, no writers)
- OCR / OMR / AI integration
- e2e / browser tests (added in slice 2)

## 4. Architecture

```
Next.js 14 App Router (single app, single port :3000)
├── UI: React 18 + TypeScript + Tailwind CSS + shadcn-style primitives
├── API: Next.js Route Handlers under /app/api/*
├── Auth: argon2 password hashing + JWT in httpOnly cookies + middleware
├── ORM: Prisma → SQLite (dev) → Postgres (prod) via DATABASE_URL
├── Validation: Zod on every API route
└── Tests: vitest for units, vitest + temp SQLite for API integration
```

One process, one `npm run dev`, no CORS. Deployable to Vercel/Render/Docker later by changing the Prisma provider and `DATABASE_URL`.

## 5. Data model

```
User
  id              cuid PK
  email           string unique
  passwordHash    string
  role            enum(ADMIN | FACULTY | STUDENT)
  createdAt       datetime

FacultyProfile
  id              cuid PK
  userId          unique FK → User.id (cascade)
  firstName       string
  lastName        string
  employeeId      string unique

StudentProfile
  id              cuid PK
  userId          unique FK → User.id (cascade)
  firstName       string
  lastName        string
  studentNumber   string unique
  yearLevel       int

AcademicYear
  id              cuid PK
  label           string unique  ("2025-2026")
  startsOn        date
  endsOn          date
  isActive        bool

Class
  id              cuid PK
  name            string
  code            string
  facultyId       FK → FacultyProfile.id
  academicYearId  FK → AcademicYear.id
  createdAt       datetime
  index           (facultyId)

ClassEnrollment
  classId         FK → Class.id (cascade)
  studentId       FK → StudentProfile.id (cascade)
  PRIMARY KEY     (classId, studentId)

Exam
  id              cuid PK
  classId         FK → Class.id (cascade)
  title           string
  instructions    text
  totalItems      int (default 75)
  passingPercent  int (default 75)
  status          enum(DRAFT | PUBLISHED | CLOSED)  default DRAFT
  createdAt       datetime
  index           (classId)

Question
  id              cuid PK
  examId          FK → Exam.id (cascade)
  number          int  (1..totalItems)
  prompt          text
  choiceA..E      string
  correctChoice   enum(A | B | C | D | E)
  UNIQUE          (examId, number)

ExamAttempt
  id                   cuid PK
  examId               FK → Exam.id (cascade)
  studentId            FK → StudentProfile.id
  score                int       nullable  (set on submit)
  percent              float     nullable  (set on submit)
  passed               bool      nullable  (set on submit)
  enteredByFacultyId   FK → FacultyProfile.id  nullable  (set on submit)
  enteredAt            datetime  nullable  (set on submit)
  status               enum(IN_PROGRESS | SUBMITTED) default IN_PROGRESS
  UNIQUE               (examId, studentId)
  index                (examId)

AttemptAnswer
  id              cuid PK
  attemptId       FK → ExamAttempt.id (cascade)
  questionId      FK → Question.id
  chosen          enum(A | B | C | D | E) nullable    -- null = blank
  isCorrect       bool                                 -- denormalized on submit
  UNIQUE          (attemptId, questionId)
  index           (attemptId)

-- forward-prep, empty in slice 1
Notification
  id              cuid PK
  userId          FK → User.id (cascade)
  type            string
  payload         json
  readAt          datetime nullable
  createdAt       datetime
  index           (userId, readAt)
```

**Why `isCorrect` is denormalized:** per-question analytics (slice 3) becomes a single `groupBy` instead of a join. The cost is one extra column written at submit time.

**Why a separate `*Profile` table:** keeps `User` purely about auth, and lets faculty/student fields evolve independently.

## 6. Auth & RBAC

- **Password hashing:** argon2id (preferred) via `argon2` npm package.
- **Token:** JWT signed with HS256 using `AUTH_SECRET` (env). Payload: `{ sub: userId, role }`. Expiry 7 days.
- **Transport:** httpOnly, SameSite=Lax, Secure in prod, cookie name `auditly_session`.
- **Middleware:** `src/middleware.ts` runs on `/faculty/:path*`, `/student/:path*`, `/admin/:path*`, and `/api/(classes|exams|attempts)/:path*`. Verifies token; redirects unauthenticated UI requests to `/login`; returns 401 JSON for API.
- **Role check:** `lib/rbac.ts` exports `requireRole(req, ['FACULTY'])` used inside route handlers. Returns 403 on mismatch.
- **Login:** `POST /api/auth/login` with `{ email, password }` → sets cookie, returns `{ user: { id, email, role, profile } }`. No password ever leaves the server.
- **No refresh tokens in slice 1.** 7-day expiry, re-login on expire. Refresh added in slice 4 if needed.

## 7. API surface (slice 1)

All non-auth routes require a valid `auditly_session` cookie.

```
POST   /api/auth/login              { email, password } → { user }
POST   /api/auth/logout             clears cookie
GET    /api/auth/me                 → { user } | 401

# faculty (role=FACULTY)
GET    /api/academic-years                     all years (read-only in slice 1;
                                                  full CRUD in admin slice 2)
GET    /api/classes                            list current faculty's classes
POST   /api/classes                            { name, code, academicYearId? }
                                                academicYearId optional; defaults
                                                to the row where isActive=true
GET    /api/classes/:id                        class + enrolled students
POST   /api/classes/:id/students               { firstName, lastName, studentNumber,
                                                  yearLevel, email, password }
                                                creates User+StudentProfile+enrollment

GET    /api/exams?classId=
POST   /api/exams                              { classId, title, instructions,
                                                  passingPercent? }
GET    /api/exams/:id                          exam + questions (no correctChoice
                                                  leak to non-faculty roles later)
PATCH  /api/exams/:id                          partial: title, instructions,
                                                  passingPercent, status
POST   /api/exams/:id/questions                bulk: [{number, prompt, A..E,
                                                  correctChoice}, ...] (idempotent
                                                  upsert by (examId, number))

GET    /api/exams/:id/attempts                 roster: every enrolled student plus
                                                  their attempt if any
POST   /api/exams/:id/attempts                 { studentId } → creates attempt
                                                  IN_PROGRESS with 75 blank
                                                  AttemptAnswers
PUT    /api/attempts/:id/answers               [{ questionId, chosen|null }, ...]
                                                  upserts answers, does NOT score
POST   /api/attempts/:id/submit                computes score, sets percent,
                                                  passed, status=SUBMITTED, stamps
                                                  enteredAt & enteredByFacultyId
```

**Validation:** every route uses a Zod schema in `lib/validation/<resource>.ts`. Invalid → 400 with `{ error, issues }`.

**Error contract:** `{ error: string, issues?: ZodIssue[] }`. HTTP codes: 400 validation, 401 unauth, 403 wrong role, 404 not found, 409 conflict (e.g., duplicate studentNumber), 500 server.

## 8. Scoring engine

```ts
// lib/scoring.ts
type AnswerKey = Map<questionId, 'A'|'B'|'C'|'D'|'E'>;
type Answer    = { questionId: string; chosen: 'A'|'B'|'C'|'D'|'E'|null };

export function score(answers: Answer[], key: AnswerKey, passingPercent: number) {
  const total = key.size;
  let correct = 0;
  const marked: Array<Answer & { isCorrect: boolean }> = [];
  for (const a of answers) {
    const right = key.get(a.questionId);
    const isCorrect = right != null && a.chosen === right;
    if (isCorrect) correct++;
    marked.push({ ...a, isCorrect });
  }
  const percent = total === 0 ? 0 : (correct / total) * 100;
  return { rawScore: correct, percent, passed: percent >= passingPercent, marked };
}
```

Pure function, no DB. Called inside `POST /api/attempts/:id/submit` inside a single Prisma transaction that updates `AttemptAnswer.isCorrect` and `ExamAttempt.{score, percent, passed, status, enteredAt, enteredByFacultyId}`.

## 9. UI surface (slice 1)

- `/login` — email + password form.
- `/faculty` — landing: list of classes, "New class" button.
- `/faculty/classes/:id` — class detail: enrolled students table, "Add student" form, list of exams, "New exam" button.
- `/faculty/exams/:id` — exam detail tabs:
  - **Questions** — 75-row editor: number, prompt, A..E, correct choice. "Save all" submits to bulk endpoint. Save/publish/close controls.
  - **Roster & answer entry** — table of enrolled students; per row a "Enter answers" button opens the answer-entry grid.
- `/faculty/attempts/:id` — answer-entry grid: 75 rows, each is question number + bubble for A/B/C/D/E + Blank. Faculty can save as draft or submit. On submit, redirect to results view.
- `/faculty/exams/:id/results` — list of submitted attempts with score/percent/pass-fail badge.

Component primitives in `components/ui/`: `Button`, `Input`, `Label`, `Card`, `Table`, `Badge`, `Toast`. No shadcn install — we write the few we need against Tailwind directly to keep the dep footprint small.

## 10. Folder structure

```
auditly/
├── prisma/
│   ├── schema.prisma
│   ├── seed.ts                            # 1 admin, 1 faculty, 1 class, 3 students
│   └── migrations/
├── src/
│   ├── app/
│   │   ├── (auth)/login/page.tsx
│   │   ├── (faculty)/faculty/
│   │   │   ├── layout.tsx                 # role-gated server component
│   │   │   ├── page.tsx                   # classes list
│   │   │   ├── classes/[classId]/page.tsx
│   │   │   ├── exams/[examId]/page.tsx
│   │   │   ├── exams/[examId]/results/page.tsx
│   │   │   └── attempts/[attemptId]/page.tsx
│   │   ├── (student)/student/page.tsx     # stub
│   │   ├── (admin)/admin/page.tsx         # stub
│   │   ├── api/
│   │   │   ├── auth/login/route.ts
│   │   │   ├── auth/logout/route.ts
│   │   │   ├── auth/me/route.ts
│   │   │   ├── academic-years/route.ts
│   │   │   ├── classes/route.ts
│   │   │   ├── classes/[id]/route.ts
│   │   │   ├── classes/[id]/students/route.ts
│   │   │   ├── exams/route.ts
│   │   │   ├── exams/[id]/route.ts
│   │   │   ├── exams/[id]/questions/route.ts
│   │   │   ├── exams/[id]/attempts/route.ts
│   │   │   ├── attempts/[id]/answers/route.ts
│   │   │   └── attempts/[id]/submit/route.ts
│   │   ├── layout.tsx
│   │   └── page.tsx                       # redirects by role
│   ├── lib/
│   │   ├── db.ts                          # Prisma singleton
│   │   ├── auth.ts                        # hash, verify, signJwt, verifyJwt
│   │   ├── session.ts                     # getCurrentUser() from cookies
│   │   ├── rbac.ts                        # requireRole()
│   │   ├── scoring.ts                     # pure scoring fn
│   │   └── validation/
│   │       ├── auth.ts
│   │       ├── class.ts
│   │       ├── exam.ts
│   │       └── attempt.ts
│   ├── components/
│   │   ├── ui/                            # Button, Input, Card, Table, Badge…
│   │   └── forms/                         # ClassForm, StudentForm, ExamForm…
│   └── middleware.ts
├── tests/
│   ├── scoring.test.ts
│   ├── auth.test.ts
│   └── api/
│       ├── classes.test.ts
│       ├── exams.test.ts
│       └── attempts.test.ts
├── .env.example
├── .env                                   # gitignored
├── package.json
├── tsconfig.json
├── tailwind.config.ts
├── postcss.config.js
├── next.config.mjs
└── README.md
```

## 11. Forward-compatibility hooks

- **OMR/OCR drop-in.** The `PUT /api/attempts/:id/answers` body is `[{ questionId, chosen|null }, ...]`. A future OMR microservice produces exactly that array from a scanned answer sheet. No schema change, no API change.
- **Analytics.** `AttemptAnswer.isCorrect` is set on submit, so per-question difficulty and per-topic performance are simple `groupBy`s. `Question` will gain a nullable `topic` column in the analytics slice — additive migration.
- **Notifications.** Table exists. Slice 1 writes nothing. Slice 4 adds writers.
- **Student portal.** Schema already supports it — `ExamAttempt` has everything a student page needs to display.

## 12. Testing strategy

- **Unit:** `lib/scoring.ts` (golden path, all blank, all wrong, partial, key/answer mismatch). `lib/auth.ts` (hash round-trip, jwt sign/verify, expired token).
- **API integration:** vitest spins up a temp SQLite file per test file via `prisma migrate deploy` against `file:./tmp/test-<n>.db`. Test client calls route handlers directly. Covers:
  - login → 200, sets cookie; wrong password → 401
  - RBAC denial for STUDENT hitting a FACULTY route → 403
  - Full golden path: login → create class → add student → create exam → bulk add questions → create attempt → put answers → submit → assert score & passed
  - Duplicate `studentNumber` → 409
- **No browser/e2e in slice 1.** Playwright in slice 2.
- Aim: scoring 100% line coverage, API routes hit every status code they can return.

## 13. Tech-stack pinning

- Node 20 LTS
- Next.js 14.x
- React 18.x, TypeScript 5.x
- Prisma 5.x, `@prisma/client`
- Tailwind 3.x, PostCSS, autoprefixer
- argon2 (native module — works on Windows via prebuilt binaries), jose (for JWT)
- zod 3.x
- vitest 1.x, @vitest/coverage-v8

`package.json` scripts: `dev`, `build`, `start`, `lint`, `test`, `db:migrate`, `db:seed`, `db:studio`.

## 14. Build order (drives the implementation plan)

1. Project scaffold (Next.js, TS, Tailwind, ESLint, vitest, folder skeleton)
2. Prisma + SQLite + schema + initial migration
3. Seed script (1 admin, 1 faculty, 1 class, 3 students, 1 draft exam, 0 questions)
4. `lib/auth.ts` + `lib/session.ts` + `lib/rbac.ts` (with unit tests)
5. `/api/auth/{login,logout,me}` + `middleware.ts`
6. `/login` page + form
7. Faculty layout shell (`/faculty/layout.tsx` role-gated)
8. Classes: `/api/classes` + `/faculty` list page + `/faculty/classes/[id]` detail
9. Students-in-class CRUD (API + form)
10. Exams: `/api/exams*` + `/faculty/exams/[examId]` shell
11. Questions bulk editor (75-row form + bulk upsert API)
12. Attempts: create + answer-entry grid + `PUT /answers`
13. `lib/scoring.ts` (unit tests first, TDD) + submit endpoint
14. Results view (`/faculty/exams/[examId]/results`)
15. Integration tests for the golden path
16. README with setup + run instructions, screenshots optional

## 15. Risks & mitigations

- **argon2 install on Windows.** Mitigation: argon2 ships Windows prebuilt binaries for Node 20. If it fails, fall back to `bcryptjs` (pure JS, slower but no native build).
- **75-question form is large.** Mitigation: virtualize the table or paginate by 25 if perf is an issue in manual testing. Start without; only add if needed.
- **SQLite enum support.** Prisma maps enums to TEXT under SQLite — same TS types. Postgres swap is provider-only, no schema rewrite.
- **Cookie + middleware on Vercel edge.** `jose` is edge-compatible; `argon2` is not, but argon2 is only called in node-runtime routes (`/api/auth/login`), not in middleware. We force-mark `middleware.ts` runtime as default (edge) and login route as `runtime = 'nodejs'`.

## 16. Open items deferred to later slices

- Student-side login/view (slice 2)
- Admin user management & academic year management (slice 2)
- Analytics dashboards + Recharts (slice 3)
- PDF/CSV/Excel exports (slice 3)
- Notifications writers + bell UI (slice 4)
- OCR/OMR microservice + answer-sheet upload UI (slice 5)
- AI insights (slice 6, if pursued)
