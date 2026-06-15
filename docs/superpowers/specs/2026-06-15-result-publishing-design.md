# Result Publishing Workflow Design

## Goal

Give faculty full control over when exam results become visible to students, ensuring fairness through simultaneous release and privacy through an explicit publish gate.

## Architecture

A `resultsPublished` flag on the `Exam` model acts as a visibility gate for student-facing views. All student-facing queries check this flag before exposing scores. A new `POST /api/exams/[id]/publish` route atomically flips the flag and batch-notifies students. Grading and publishing are entirely separate, independent actions.

## Tech Stack

Next.js 14 App Router, Prisma 5/SQLite, Zod, existing `requireRole` RBAC, existing `Notification` model.

---

## Lifecycle Model

Two separate lifecycles govern an exam. They must never be conflated:

**Exam content lifecycle** (what state the exam is in for faculty operations):
```
DRAFT → ACTIVE (PUBLISHED in Exam.status) → CLOSED (archived, no submissions allowed)
```

**Result visibility lifecycle** (what students can see — driven by `resultsPublished` flag):
```
UNPUBLISHED (resultsPublished = false) → PUBLISHED (resultsPublished = true)
```

`DRAFT`, `PUBLISHED`, and `CLOSED` in `Exam.status` describe exam availability, not result visibility. `resultsPublished` is the only field that controls student access to scores and assessments. The two lifecycles operate independently.

### Student result visibility state

Derived at query time from attempt status + exam flag. Never stored separately.

| `attempt.status` | `exam.resultsPublished` | Student visibility state |
|---|---|---|
| `IN_PROGRESS` | either | Hidden from results UI entirely |
| `SUBMITTED` | `false` | **Pending Release** — title, subject, date, status only |
| `SUBMITTED` | `true` | **Released** — full scores, assessments, analytics |

**SUBMITTED invariant:** `status: "SUBMITTED"` represents a finalized graded attempt snapshot. Grading status and result visibility status are separate concerns — a SUBMITTED attempt may or may not be visible to the student depending on `exam.resultsPublished`.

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

## Irreversibility Rule

**Publishing is a one-way operation in V1.** Once `resultsPublished = true`, it stays true permanently.

Enforcement:
- The `POST /api/exams/[id]/publish` route returns `409` if `exam.resultsPublished` is already `true` (via optimistic lock — see API section).
- **No API route exists to set `resultsPublished` back to `false` in V1.** Any future unpublish feature requires a new design.

---

## Snapshot Integrity Rules

**Score immutability:** `ExamAttempt.score`, `.percent`, and `.passed` are computed once on submit and stored. The student API reads these stored values — it never recomputes them. Published results are safe from scoring drift by construction.

**Regrading lock:** Two guards in the submit route prevent regrading after publish:
1. `if (attempt.status === "SUBMITTED") → 409` (existing — prevents re-submission at attempt level)
2. `if (exam.resultsPublished) → 409 "Exam results have been published — regrading is not permitted."` (new — prevents re-submission at exam level)

**Post-publication question edits:** Faculty may still edit question text via the Questions Editor after publishing. Stored scores are unaffected (computed against the answer key at submit time). This is a known V1 limitation. A warning banner on the Questions Editor when `resultsPublished = true` is a V2 concern.

**V1 constraint:** One final submission per student per exam, enforced by `@@unique([examId, studentId])` on `ExamAttempt`. Multi-attempt versioning requires an additional design layer (out of scope).

---

## Notification Rules

**Notification.payload is ALWAYS stored as a serialized JSON string via `JSON.stringify`. No exceptions.** This is required because `Notification.payload` is a `String` column in SQLite (the DB has no native JSON type). All existing notification code in the codebase uses this convention.

**Notifications are not deduplicated within the publish fanout in V1.** Idempotency is handled at the publish route level only (the optimistic lock ensures `notifyStudents` is called at most once per publish event). Retry logic for failed notification fanouts is a V2 concern.

| Event | Old behavior | New behavior |
|---|---|---|
| Faculty grades a paper (`submit` route) | `RESULT_RELEASED` notification sent to student | **No notification sent** |
| Faculty publishes exam (`publish` route) | (no event) | `RESULTS_PUBLISHED` batch notification to all students with SUBMITTED attempts |

`RESULTS_PUBLISHED` payload:
```json
{ "examTitle": "...", "examId": "...", "attemptId": "..." }
```

---

## API Layer

### New route: `POST /api/exams/[id]/publish`

Auth: `requireRole(["FACULTY"])` + exam ownership (`exam.class.facultyId === auth.user.facultyId`).

**Execution order — must not be reordered:**
1. Snapshot submitted attempts (before any state change — clean boundary, no timing ambiguity)
2. Atomic publish via optimistic lock
3. Send notifications using the pre-publish snapshot

```ts
// Step 1: Snapshot SUBMITTED attempts BEFORE publishing.
// This establishes a clean boundary: notifyStudents uses this snapshot,
// not a post-publish query, to avoid timing ambiguity with concurrent grading.
async function snapshotSubmittedAttempts(examId: string) {
  return prisma.examAttempt.findMany({
    where: { examId, status: "SUBMITTED" },
    include: { student: { include: { user: true } } },
  });
}

// Step 2: Atomic publish via optimistic lock.
// updateMany with { resultsPublished: false } eliminates check-then-act race.
// Two concurrent requests: one gets count=1 (success), the other gets count=0 (already published).
async function setExamPublishedState(examId: string, facultyId: string, now: Date) {
  const { count } = await prisma.exam.updateMany({
    where: { id: examId, resultsPublished: false },
    data: { resultsPublished: true, resultsPublishedAt: now, publishedById: facultyId },
  });
  return count; // 1 = success, 0 = already published (race)
}

// Step 3: Post-commit fanout using pre-publish snapshot.
// Never called in the already_published path.
async function sendPublishNotifications(
  snapshot: Awaited<ReturnType<typeof snapshotSubmittedAttempts>>,
  examId: string,
  examTitle: string
): Promise<number> {
  if (snapshot.length === 0) return 0;
  await prisma.notification.createMany({
    data: snapshot.map((a) => ({
      userId: a.student.userId,
      type: "RESULTS_PUBLISHED",
      payload: JSON.stringify({ examTitle, examId, attemptId: a.id }), // always JSON.stringify
    })),
  });
  return snapshot.length;
}

// Route handler
// Normalized response — same shape for all outcomes (prevents frontend branching bugs):
// { ok: true, status: "published" | "already_published" | "no_submissions", publishedAt: Date | null, studentCount: number }

const now = new Date(); // single timestamp for DB write and response

// Step 1: snapshot before any state change
const snapshot = await snapshotSubmittedAttempts(examId);

// Step 2: atomic publish
const count = await setExamPublishedState(examId, facultyId, now);

if (count === 0) {
  // Idempotent path: already published by this or a concurrent request.
  // sendPublishNotifications is NOT called — no duplicate notifications.
  return { ok: true, status: "already_published", publishedAt: null, studentCount: 0 };
}

// Step 3: notify using pre-publish snapshot (exam is now published)
if (snapshot.length === 0) {
  return { ok: true, status: "no_submissions", publishedAt: now, studentCount: 0 };
}

let studentCount = 0;
try {
  studentCount = await sendPublishNotifications(snapshot, examId, exam.title);
} catch (err) {
  console.error("[publish] notification fanout failed:", err);
  // Exam is published. Notification failure is logged, never surfaced to client.
  // Affected students can still see results by visiting the portal.
}

return { ok: true, status: "published", publishedAt: now, studentCount };
```

### Modified: `POST /api/attempts/[id]/submit`

**Remove** the `notification.create` block (type `RESULT_RELEASED`) from the transaction.

**Add** after fetching the attempt (alongside existing ownership check):
```ts
if (exam.resultsPublished) {
  return jsonError("Exam results have been published — regrading is not permitted.", 409);
}
```

### Modified: `GET /api/student/attempts/[id]`

Ownership check is required before any data is returned — including the pending response. This prevents students from using attempt IDs to learn about other students' exams:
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
    // enteredAt is intentionally included — shows the student when their paper was checked.
    // No score, percent, passed, answers, feedback, isCorrect, topic breakdown.
  });
}
// ...existing full result response (unchanged)
```

### Modified: `GET /api/student/attempts` (list)

Include `resultsPublished` and `resultsPublishedAt` in the Exam select so the client can determine display state per attempt without additional requests.

---

## Faculty Results Page

File: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

### Publication status banner

Rendered above the stat cards.

**Unpublished:**
```
[amber banner]
Results Status: Unpublished — Students cannot view results yet.
[Preview Student Assessment ↗]   [Publish Results button]
```

**Published:**
```
[green banner]
Results published on [resultsPublishedAt formatted] · Published by: [publishedBy.firstName] [publishedBy.lastName]
```

### PublishResultsButton client component

New file: `src/components/PublishResultsButton.tsx`

Receives `examId` and `studentCount` (number of SUBMITTED attempts at page render time) as props.

Flow:
1. Click → confirmation dialog: *"Are you sure you want to publish results? This will make exam results and assessments visible to all [N] students simultaneously. This action cannot be undone."*
2. Confirm → `POST /api/exams/[examId]/publish`
3. On `status: "published"` → `router.refresh()`
4. On `status: "already_published"` or `"no_submissions"` → `router.refresh()` (idempotent)
5. On HTTP error → inline error message in dialog, button re-enabled

### Preview Student Assessment

Links to `/faculty/exams/[examId]/preview/[attemptId]` in a new tab. Populated with the `id` of the first SUBMITTED attempt (if any).

New file: `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx`

**Rule:** Faculty preview reuses **presentational components only**, not data-fetch logic from student routes. This prevents the preview from accidentally bypassing future student-side restrictions as the codebase evolves.

Implementation:
- Faculty Server Component — authenticates as faculty, verifies exam ownership
- Fetches attempt data directly from Prisma (same data shape as student page, different auth)
- Renders the exact same presentational components as the student detail page: `Card`, `AnimatedBar`, `Badge`, insight card, topic breakdown, feedback block
- Shows a banner: *"Faculty Preview — This is how the student will see their result after publication."*
- Does NOT import from or call `src/app/(student)/…` routes

---

## Student UI Changes

### `/student/exams` — Exams list

Query updated to include `exam.resultsPublished`. Each attempt card renders based on publication state:

**Published (Released):** Existing card — score, Pass/Fail badge, "View Result →" link. Unchanged.

**Unpublished (Pending Release):**
```
[Card — no left border color accent]
Exam Title
CLASS-CODE · Date taken
[Badge: "Pending Release" — neutral/slate variant]   (no score shown, no link)
```

### `/student/exams/[attemptId]` — Detail page

Checks `attempt.exam.resultsPublished`. If `false`, renders a placeholder — no score, no breakdown:

```
← Back to My Exams
[Exam Title]
[CLASS-CODE · Date taken]

[amber info box]
"Your exam results are being prepared for release.
 Your instructor will make your results available when they are ready."
```

The page renders successfully (no 404/403). The student is entitled to know the exam exists and has been checked.

### `/student` — Dashboard

Performance statistics are split by publication state. Labels make the scope explicit:

| Stat | Scope | Label |
|---|---|---|
| **Exams Taken** | All SUBMITTED attempts (pending + released) | "Total graded" |
| **Passed / Failed** | Published attempts only | "(published results)" |
| **Overall Average** | Published attempts only | "(published results)" |
| **Score Trend** | Published attempts only | "Published exams · last N" |
| **Latest Result card** | Most recent published attempt | Unchanged |

**Pending notice** — if any SUBMITTED+unpublished attempts exist, shown as a small informational line below the stat cards (not a major stat card):
```
[N] result(s) pending faculty release
```

The split labeling prevents UX confusion: a student who sees "10 exams taken" and "6 results in trend" understands why — the remaining 4 are pending release.

---

## Access Control Summary

| Surface | Guard | Notes |
|---|---|---|
| `POST /api/exams/[id]/publish` | `requireRole(["FACULTY"])` + exam ownership | New route |
| `GET /api/student/attempts/[id]` | Student ownership (403 if mismatch) + `resultsPublished` gate | Modified |
| `GET /api/student/attempts` | Student role; adds `resultsPublished` to shape | Modified |
| `/student/exams/[attemptId]` page | `resultsPublished` check; placeholder if false | Modified |
| `/student` dashboard | Stats computed from published only; pending count shown | Modified |
| `/faculty/…/preview/[attemptId]` | `requireRole(["FACULTY"])` + exam ownership | New route |
| Submit route regrading | `resultsPublished` guard → 409 | Modified |
| All existing faculty routes | No change — faculty always sees full data | Unchanged |

**Never exposed to students regardless of publication state:** `correctChoice`, other students' data, raw answer keys. These exclusions are present in all current student routes and remain unchanged.

---

## File Map

| File | Action | What changes |
|---|---|---|
| `prisma/schema.prisma` | Modify | Add 3 fields to Exam + named relation on FacultyProfile |
| `prisma/migrations/…` | Create | Migration for new Exam fields |
| `src/app/api/exams/[id]/publish/route.ts` | **Create** | Publish route: snapshot → atomic update → fanout |
| `src/app/api/attempts/[id]/submit/route.ts` | Modify | Remove RESULT_RELEASED; add regrading guard |
| `src/app/api/student/attempts/route.ts` | Modify | Include `resultsPublished` in response shape |
| `src/app/api/student/attempts/[id]/route.ts` | Modify | Ownership check; pending response; gate on `resultsPublished` |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify | Status banner; pass props to PublishResultsButton |
| `src/components/PublishResultsButton.tsx` | **Create** | Client component: confirm dialog + POST + refresh |
| `src/app/(faculty)/faculty/exams/[examId]/preview/[attemptId]/page.tsx` | **Create** | Faculty preview (presentational components only, faculty auth) |
| `src/app/(student)/student/exams/[attemptId]/page.tsx` | Modify | Pending Release placeholder when not published |
| `src/app/(student)/student/exams/page.tsx` | Modify | "Pending Release" badge; no score in card |
| `src/app/(student)/student/page.tsx` | Modify | Stats from published only; pending notice; explicit labels |
