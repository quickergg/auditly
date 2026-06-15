# Result Publishing Workflow Design

## Goal

Give faculty full control over when exam results become visible to students, ensuring fairness through simultaneous release and privacy through an explicit publish gate.

## Architecture

An `resultsPublished` flag on the `Exam` model acts as a visibility gate. All student-facing queries check this flag before exposing scores. A new `POST /api/exams/[id]/publish` route atomically flips the flag and batch-notifies students. Grading and publishing are separate, independent actions.

## Tech Stack

Next.js 14 App Router, Prisma 5/SQLite, Zod, existing `requireRole` RBAC, existing `Notification` model.

---

## State Machine

```
Exam: DRAFT → PUBLISHED → [attempts created via OMR/manual entry] → CLOSED
                                                 ↓
                                   resultsPublished = false  →  "Pending Release"
                                                 ↓
                                   resultsPublished = true   →  "Released"
```

Student result visibility state (derived at query time, not stored):

| `attempt.status` | `exam.resultsPublished` | Student visibility state |
|---|---|---|
| `IN_PROGRESS` | either | Hidden from results UI entirely |
| `SUBMITTED` | `false` | **Pending Release** — title, subject, date, status only |
| `SUBMITTED` | `true` | **Released** — full scores, assessments, analytics |

**Hard invariant:** `status: "SUBMITTED"` is the authoritative final graded state. Any future attempt status additions must update this invariant or introduce a migration.

---

## Schema Changes

Add three fields to the `Exam` model and a named relation to `FacultyProfile`:

```prisma
model Exam {
  // ...existing fields unchanged...
  resultsPublished   Boolean        @default(false)
  resultsPublishedAt DateTime?
  publishedById      String?
  publishedBy        FacultyProfile? @relation("publishedExams", fields: [publishedById], references: [id])
}

model FacultyProfile {
  // ...existing fields unchanged...
  publishedExams  Exam[]  @relation("publishedExams")
}
```

Migration impact: `resultsPublished` defaults to `false`; `resultsPublishedAt` and `publishedById` are nullable. All existing rows automatically stay in "unpublished" state — no data migration needed.

---

## Snapshot Integrity Rules

**Immutability:** `ExamAttempt.score`, `.percent`, and `.passed` are computed once on submit and stored. The student API reads these stored values — it never recomputes them. Published results are safe from scoring drift by construction.

**Regrading lock:** Two guards in the submit route prevent regrading after publish:
1. `if (attempt.status === "SUBMITTED") → 409` (existing, prevents re-submission)
2. `if (exam.resultsPublished) → 409 "Exam results have been published — regrading is not permitted."` (new)

**Post-publication question edits:** In V1, faculty may still edit question text via the Questions Editor after publishing. Stored scores are unaffected (they were computed against the answer key at submit time). This is a known V1 limitation; a warning banner on the Questions Editor noting "Results are published" is a V2 concern.

**V1 constraint:** One final submission per student per exam is enforced by `@@unique([examId, studentId])` on `ExamAttempt`. Multi-attempt versioning requires an additional design layer (out of scope).

---

## API Layer

### New route: `POST /api/exams/[id]/publish`

Auth: `requireRole(["FACULTY"])` + exam ownership (`exam.class.facultyId === auth.user.facultyId`).

```ts
// Two helper functions — cleanly separated concerns

async function publishExam(examId: string, facultyId: string, now: Date) {
  // Atomic optimistic lock via updateMany.
  // Eliminates check-then-act race: two concurrent requests both run this;
  // the second gets count=0 and returns alreadyPublished without notifying.
  const { count } = await prisma.exam.updateMany({
    where: { id: examId, resultsPublished: false },
    data: { resultsPublished: true, resultsPublishedAt: now, publishedById: facultyId },
  });
  return count; // 1 = success, 0 = already published
}

async function notifyStudents(examId: string, examTitle: string): Promise<number> {
  // Post-commit fanout. Never called in the already_published path.
  const submitted = await prisma.examAttempt.findMany({
    where: { examId, status: "SUBMITTED" }, // hard invariant
    include: { student: { include: { user: true } } },
  });
  if (submitted.length === 0) return 0;
  await prisma.notification.createMany({
    data: submitted.map((a) => ({
      userId: a.student.userId,
      type: "RESULTS_PUBLISHED",
      payload: JSON.stringify({ examTitle, examId, attemptId: a.id }),
    })),
  });
  return submitted.length;
}

// Route handler
// POST /api/exams/[id]/publish
// Normalized response shape for all outcomes:
// { ok: true, status: "published" | "already_published" | "no_submissions", publishedAt: Date | null, studentCount: number }

const now = new Date(); // single source for DB write and response

const count = await publishExam(examId, facultyId, now);

if (count === 0) {
  // Idempotent: already published (race condition or client retry)
  return { ok: true, status: "already_published", publishedAt: null, studentCount: 0 };
}

// Exam is now published. Notify students (post-commit, non-blocking).
let studentCount = 0;
try {
  studentCount = await notifyStudents(examId, exam.title);
} catch (err) {
  console.error("[publish] notification fanout failed:", err);
  // Exam is published. Notification failure is logged, never surfaced to client.
}

if (studentCount === 0) {
  return { ok: true, status: "no_submissions", publishedAt: now, studentCount: 0 };
}

return { ok: true, status: "published", publishedAt: now, studentCount };
```

### Modified: `POST /api/attempts/[id]/submit`

**Remove** the `notification.create` block (type `RESULT_RELEASED`) from the transaction.

**Add** after existing ownership check:
```ts
if (exam.resultsPublished) {
  return jsonError("Exam results have been published — regrading is not permitted.", 409);
}
```

### Modified: `GET /api/student/attempts/[id]`

Ownership check required before any data is returned (existing pattern, made explicit):
```ts
if (attempt.studentId !== auth.user.studentId) return jsonError("Forbidden", 403);
```

Gate on publication before exposing any result data:
```ts
if (!attempt.exam.resultsPublished) {
  return NextResponse.json({
    pending: true,
    examTitle: attempt.exam.title,
    enteredAt: attempt.enteredAt,
    // Nothing else — no score, percent, passed, answers, feedback, isCorrect, topic breakdown
  });
}
// ...existing full result response (unchanged)
```

### Modified: `GET /api/student/attempts` (list)

Include `resultsPublished` and `resultsPublishedAt` in the Exam select so the client can determine display state per attempt.

---

## Faculty Results Page

File: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

### Publication status banner

Rendered above the stat cards. Implemented as a Server Component section — no interactivity needed for the banner itself.

**Unpublished:**
```
[amber/yellow banner]
Results Status: Unpublished — Students cannot view results yet.
[Preview Student Assessment ↗]   [Publish Results]
```

**Published:**
```
[green banner]
Results published on [resultsPublishedAt formatted] · Published by: [publishedBy.firstName] [publishedBy.lastName]
```

### PublishResultsButton client component

New file: `src/components/PublishResultsButton.tsx`

- Receives `examId`, `studentCount` (number of submitted attempts) as props
- Click → confirmation dialog:
  > "Are you sure you want to publish results? This will make exam results and assessments visible to all [N] students simultaneously. This action cannot be undone."
- Confirm → `POST /api/exams/[examId]/publish` → on success (`status: "published"` or `"no_submissions"`) → `router.refresh()`
- On `status: "already_published"` → `router.refresh()` (idempotent)
- On HTTP error → inline error message in dialog, button re-enabled

### Preview Student Assessment

Links to `/faculty/exams/[examId]/preview/[attemptId]` in a new tab, populated with the ID of the first submitted attempt.

New file: `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx`

This is a Faculty Server Component that:
- Authenticates as faculty + verifies exam ownership
- Fetches the same attempt data as the student detail page
- Renders the exact same components (`Card`, `AnimatedBar`, `Badge`, insight, topic breakdown, feedback) as `src/app/(student)/student/exams/[attemptId]/page.tsx`
- Shows a banner: "Faculty Preview — This is how the student will see their result after publication."

**No separate preview rendering logic.** The same presentational components are shared. If the student view changes, the faculty preview automatically matches.

---

## Student UI Changes

### `/student/exams` — Exams list

Query updated to include `exam.resultsPublished`. Each attempt card renders based on publication state:

**Published (Released):** Existing card — score, Pass/Fail badge, "View Result →" link. Unchanged.

**Unpublished (Pending Release):**
```
[Card with no left border color]
Exam Title
CLASS-CODE · Date taken
[Badge: "Pending Release" neutral/slate variant]       (no score shown)
[no action link]
```

### `/student/exams/[attemptId]` — Detail page

Checks `attempt.exam.resultsPublished`. If `false`, renders:

```
← Back to My Exams
[Exam Title]
[CLASS-CODE · Date taken]

[amber info box]
"Your exam results are being prepared for release.
 Your instructor will make your results available when they are ready."
```

No score hero, no correct/incorrect counts, no topic breakdown, no insight card, no assessment. The page renders successfully (no 404/403) — the student is entitled to know the exam exists.

### `/student` — Dashboard

Statistics are split by publication state:

- **Pass count, fail count, overall average, score trend chart** — only `resultsPublished = true` attempts
- **Exams Taken stat card** — all `SUBMITTED` attempts (pending + released) — shows total graded
- **Pending notice** — if any `SUBMITTED` but unpublished attempts exist, a subtle line below the stat cards:
  ```
  [N] result(s) pending faculty release
  ```
  Not a stat card — a small informational note only.
- **Latest Result card** — only the most recent published attempt
- **Score Trend chart** — only published attempts

---

## Access Control Summary

| Surface | Guard | Notes |
|---|---|---|
| `POST /api/exams/[id]/publish` | `requireRole(["FACULTY"])` + exam ownership | New route |
| `GET /api/student/attempts/[id]` | Student ownership + `resultsPublished` gate | Modified |
| `GET /api/student/attempts` | Student role | Adds `resultsPublished` to shape |
| `/student/exams/[attemptId]` page | `resultsPublished` check, placeholder if false | Modified |
| `/student` dashboard | Stats computed from published only | Modified |
| `/faculty/…/preview/[attemptId]` | `requireRole(["FACULTY"])` + exam ownership | New route |
| All existing faculty routes | No change — faculty always sees full data | Unchanged |
| Submit route regrading | `resultsPublished` guard → 409 | Modified |

**Never exposed to students regardless of publication state:** `correctChoice`, other students' data, raw answer keys. These exclusions are present in all current student routes and remain unchanged.

---

## Notification Changes

| Event | Old behavior | New behavior |
|---|---|---|
| Faculty grades a paper (submit) | `RESULT_RELEASED` notification → student | No notification |
| Faculty publishes exam | (no event) | `RESULTS_PUBLISHED` batch notification → all students with submitted attempts |

`RESULTS_PUBLISHED` notification payload:
```json
{ "examTitle": "...", "examId": "...", "attemptId": "..." }
```

---

## File Map

| File | Action | What changes |
|---|---|---|
| `prisma/schema.prisma` | Modify | Add 3 fields to Exam + named relation on FacultyProfile |
| `prisma/migrations/…` | Create | Migration for new Exam fields |
| `src/app/api/exams/[id]/publish/route.ts` | **Create** | Publish route (atomic update + fanout) |
| `src/app/api/attempts/[id]/submit/route.ts` | Modify | Remove RESULT_RELEASED; add regrading guard |
| `src/app/api/student/attempts/route.ts` | Modify | Include `resultsPublished` in response shape |
| `src/app/api/student/attempts/[id]/route.ts` | Modify | Gate on `resultsPublished`; pending response |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify | Status banner + pass PublishResultsButton props |
| `src/components/PublishResultsButton.tsx` | **Create** | Client component: confirm dialog + POST |
| `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx` | **Create** | Faculty preview of student result view |
| `src/app/(student)/student/exams/[attemptId]/page.tsx` | Modify | Pending Release placeholder |
| `src/app/(student)/student/exams/page.tsx` | Modify | "Pending Release" badge state |
| `src/app/(student)/student/page.tsx` | Modify | Stats from published only + pending notice |
