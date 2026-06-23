# Class Invite + Student Self-Registration — Design Spec
Date: 2026-06-24

## Overview

Faculty can generate a shareable invite link for a class. Students open the link, create an account, and are automatically enrolled. After registration, students see a new Classes page that shows only exams belonging to each class.

---

## 1. Data Model

### New model: `ClassInvite`

```prisma
model ClassInvite {
  id        String    @id @default(cuid())
  classId   String
  class     Class     @relation(fields: [classId], references: [id], onDelete: Cascade)
  token     String    @unique
  createdAt DateTime  @default(now())
  revokedAt DateTime?
  expiresAt DateTime? // nullable — expiry logic reserved for a future iteration

  @@index([classId])
}
```

Add back-relation to `Class`:

```prisma
model Class {
  // ... existing fields unchanged ...
  invites ClassInvite[]
}
```

### Active invite definition

An invite is active when both conditions are true:

```ts
const now = new Date();

const activeInviteWhere = {
  classId,
  revokedAt: null,
  OR: [
    { expiresAt: null },
    { expiresAt: { gt: now } },
  ],
};
```

This helper must be used consistently everywhere an active invite is queried. Never assume the latest invite row is active without applying these conditions.

### Token generation

```ts
import crypto from "crypto";
const token = crypto.randomBytes(32).toString("hex"); // 64-char hex
```

### Regeneration behavior

Revoking + creating runs inside a Prisma transaction:
1. `updateMany` — set `revokedAt = now()` for all active invites on the class.
2. `create` — insert new `ClassInvite` row with a fresh token.

### Enrollment model

`ClassEnrollment` already exists with `@@id([classId, studentId])`. No changes needed.

---

## 2. API Routes

Five new endpoints. All use `runtime = "nodejs"`.

### Faculty — authenticated, FACULTY role

#### `POST /api/classes/[id]/invite`
Idempotent generate. Uses the same faculty ownership guard as existing class student/exam APIs.

- If an active invite exists → return it.
- If not → create one.
- Response: `{ token: string, createdAt: string }`

#### `POST /api/classes/[id]/invite/regenerate`
Revoke + create in a single transaction.

- Response: `{ token: string, createdAt: string }`

### Public — no auth required

#### `GET /api/invite/[token]`
Validate token using `activeInviteWhere`. Does not expose class ID or enrollment data.

Valid response:
```json
{ "valid": true, "className": "BSA 1-A", "facultyName": "Juan dela Cruz" }
```

Invalid response:
```json
{ "valid": false, "reason": "not_found" | "revoked" | "expired" }
```

#### `POST /api/invite/[token]/register`
Body: `{ firstName, lastName, studentNumber, yearLevel, email, password, confirmPassword }`

Steps:
1. Validate token active (return `{ error: "invalid_invite" }` if not).
2. Validate body with Zod schema (student number format, password match, required fields).
3. Prisma transaction:
   a. Create `User` (role: STUDENT) + `StudentProfile`.
   b. Create `ClassEnrollment`.
4. After successful transaction, sign session token via `signSessionToken`.
5. Set `auditly_session` cookie (same settings as login route).
6. Return `{ ok: true }`.

Error shapes:
```ts
{ error: "invalid_invite" }      // 400
{ error: "duplicate_email" }     // 409
{ error: "duplicate_student_number" } // 409
{ error: "Invalid input", issues: [...] } // 400
```

### Authenticated student

#### `POST /api/invite/[token]/join`
Requires valid student session.

- Validate token active → `{ error: "invalid_invite" }` if not.
- Check if already enrolled → return `{ ok: true, classId }` immediately (idempotent, 200).
- Create `ClassEnrollment`.
- Return `{ ok: true, classId }`.

---

## 3. Faculty UI

### Button placement

In the Students tab header row of `/faculty/classes/[classId]`, add "Invite Students" next to "Add Student":

```
[Enrolled Students  N]        [Invite Students]  [Add Student]
```

- "Add Student" remains primary (brand-600 filled button).
- "Invite Students" is secondary/ghost styled (outline or muted variant).

### `InviteStudentsModal` component

Mirrors `AddStudentModal` exactly in structure:
- Same overlay: `fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px]`
- Same card: `max-w-xl rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700`
- Same header: title + X close button with `border-b`
- Body: `px-5 py-5`

On open, calls `POST /api/classes/[id]/invite`.

#### Modal states

**Loading** — spinner while the generate call resolves.

**Active invite shown:**
```
Invite Students

Anyone with this link can create a student account and join [Class Name].

Desktop:  [readonly URL input — full width]  [Copy]
Mobile:   [readonly URL input — full width]
          [Copy — full width]

[Regenerate invite]
```

- URL field: read-only `<input>` with full width. Easy to select/copy on mobile.
- "Copy" button: calls `navigator.clipboard.writeText`. Shows checkmark + "Copied!" for 2 seconds, then reverts.
- "Regenerate invite": text-style secondary button (not a hyperlink, not brand-colored). Calls `POST .../invite/regenerate` and updates the URL in place — no modal close/reopen.

**Error state** — inline error with retry button.

---

## 4. Public Join Page

### Route group

```
src/app/(join)/
  layout.tsx          ← minimal layout, no AppShell, no nav
  join/class/[token]/
    page.tsx          ← server component
    AutoJoinInvite.tsx ← tiny client component for logged-in student path
```

Layout: centered container, neutral background, matching the login page feel. No navigation.

### Server component behavior

The server component validates the invite directly via server-side Prisma query (not via internal HTTP fetch). Keeps server data access consistent with the rest of the codebase.

#### Session detection (server-side, before rendering)

1. **Valid student session** → render `<AutoJoinInvite token={token} />` — auto-join client component, then redirect to `/student/classes`.
2. **Non-student session** (faculty/admin) → render neutral message: "This link is for students only."
3. **No session + invalid token** → render invalid state.
4. **No session + valid token** → render registration form.

#### Invalid invite state (no form)

```
[Wordmark]

This invite link is not valid.

It may have been revoked or never existed.
Contact your faculty for a new link.
```

#### Valid invite state (registration form)

```
Join [Class Name]
Taught by [Faculty First Last]

Create your student account to join this class.

Student #         [input]
                  Format: 2025-12345-LQ-0

Year Level        [number input, min=1 max=6]

First Name        [input]
Last Name         [input]

Email             [input]
Password          [input]
Confirm Password  [input]

[Create account and join]

Already have an account?
[Sign in and join this class]  → /login?next=%2Fjoin%2Fclass%2F[token]
```

- Student # uses the same `formatStudentNumber` auto-formatter from `AddStudentForm`.
- On submit: calls `POST /api/invite/[token]/register`. On success, redirects to `/student/classes`.

#### Client-side validation (before submit)

- Student number matches `/^\d{4}-\d{5}-[A-Z]{2}-\d$/`
- Password and confirmPassword match
- All fields required

#### Inline error messages (below submit button)

| Error key | Message shown |
|---|---|
| `duplicate_email` | An account with this email already exists. Sign in and join instead. |
| `duplicate_student_number` | This student number is already registered. |
| `invalid_invite` | This invite link is no longer valid. |
| Generic | Something went wrong. Please try again. |

### `AutoJoinInvite` client component

Used when a valid student session is already present. Calls the join endpoint exactly once via `useEffect` — no render loop.

```ts
useEffect(() => {
  fetch(`/api/invite/${token}/join`, { method: "POST" })
    .then(() => router.replace("/student/classes"));
}, []);
```

Renders a loading state while the request is in flight.

### Invite token in login redirect

The `next` param must be URL-encoded:

```
/login?next=%2Fjoin%2Fclass%2F[token]
```

The existing `LoginForm` already reads `params.get("next")` and uses it as the post-login redirect — no changes needed to the login form.

---

## 5. Student Classes Pages

### Navigation update (`StudentNav`)

Add "Classes" between Dashboard and Exams:

```ts
const links = [
  { href: "/student",               label: "Dashboard",      exact: true  },
  { href: "/student/classes",       label: "Classes",        exact: false },
  { href: "/student/exams",         label: "Exams",          exact: false },
  { href: "/student/notifications", label: "Notifications",  exact: false },
];
```

The existing `/student/exams` flat all-exams view is unchanged.

### `/student/classes` — Classes list page

Server component. Redirects to `/login` if no valid student session.

Fetches enrollments with class + faculty + active exam count:

```ts
prisma.classEnrollment.findMany({
  where: { studentId: user.studentId },
  include: {
    class: {
      include: {
        faculty: true,
        academicYear: true,
        _count: { select: { exams: { where: { archivedAt: null } } } },
      },
    },
  },
})
```

#### Empty state

```
No classes yet.
Your classes will appear here once you join via an invite link.
```

#### Populated state

Grid of clickable cards — each card is a `<Link href="/student/classes/[classId]">` wrapping `Card` + `CardBody`. No "View →" text.

Card content:
- Class code (prominent)
- Class name
- Faculty full name
- `N exam(s)` — total active (non-archived) exams in the class

### `/student/classes/[classId]` — Class detail page

Server component.

1. Fetch enrollment: `prisma.classEnrollment.findUnique({ where: { classId_studentId: { classId, studentId } } })`.
2. If not enrolled → `redirect("/student/classes")`.
3. Fetch attempts scoped to this class:

```ts
prisma.examAttempt.findMany({
  where: { studentId: user.studentId!, status: "SUBMITTED", exam: { classId } },
  include: { exam: { include: { class: { include: { faculty: true } } } } },
  orderBy: { enteredAt: "desc" },
})
```

4. Apply same results-published sanitization as the existing exams page.
5. Pass to `ExamsClient`.

#### Page structure

```
← Classes                         (breadcrumb)

BSA 1-A
Prof. Juan dela Cruz · S.Y. 2024-2025

My Exams

[ExamsClient — scoped attempts]
```

#### `ExamsClient` empty state when class-scoped

When rendered from the class detail page, pass an optional `emptyMessage` prop (or use context):

```
No exams available for this class yet.
```

versus the default on `/student/exams`:

```
No exam results yet.
Your results will appear here after faculty records your scores.
```

---

## 6. Edge Cases

| Case | Behavior |
|---|---|
| Token not found | `GET /api/invite/[token]` → `valid: false, reason: "not_found"`. Join page shows invalid state. |
| Token revoked | Same as above, `reason: "revoked"`. |
| Token expired | Same as above, `reason: "expired"`. (Logic deferred but shape is defined.) |
| Invalid student number format | Client-side validation before submit. |
| Email already exists | `409 duplicate_email`. Show inline message with sign-in link. |
| Student number already exists | `409 duplicate_student_number`. Inline error. |
| Password mismatch | Client-side validation before submit. |
| Already enrolled (join endpoint) | `200 ok: true` — idempotent. Redirect to `/student/classes`. |
| Faculty/admin opens invite link | Neutral server-rendered message: "This link is for students only." |
| Class has no exams | Class detail renders `ExamsClient` with empty attempts → class-scoped empty state. |
| Student has no classes | `/student/classes` renders empty state. |
| Server error during registration | Generic error message, no partial state left (transaction rolls back). |

---

## 7. Security Requirements

- Token is 32 random bytes (64-char hex) — not derived from class ID or any predictable value.
- Invite validation always uses `activeInviteWhere` — never trusts token alone without revocation/expiry check.
- Public endpoints (`GET /api/invite/[token]`, `POST /api/invite/[token]/register`) do not expose class ID, student IDs, or enrollment counts.
- Passwords hashed with argon2 via existing `hashPassword` utility.
- Session cookie set with `httpOnly: true, sameSite: "lax", secure: (NODE_ENV === "production")`.
- Faculty ownership guard on all `/api/classes/[id]/invite*` routes.
- Enrollment is created inside the same transaction as account creation — no partial state possible.

---

## 8. Files Affected

### New files
- `prisma/migrations/YYYYMMDDHHMMSS_add_class_invite/migration.sql`
- `src/app/(join)/layout.tsx`
- `src/app/(join)/join/class/[token]/page.tsx`
- `src/app/(join)/join/class/[token]/AutoJoinInvite.tsx`
- `src/app/(student)/student/classes/page.tsx`
- `src/app/(student)/student/classes/[classId]/page.tsx`
- `src/app/api/classes/[id]/invite/route.ts`
- `src/app/api/classes/[id]/invite/regenerate/route.ts`
- `src/app/api/invite/[token]/route.ts`
- `src/app/api/invite/[token]/register/route.ts`
- `src/app/api/invite/[token]/join/route.ts`
- `src/app/(faculty)/faculty/classes/[classId]/InviteStudentsModal.tsx`
- `src/lib/validation/invite.ts`

### Modified files
- `prisma/schema.prisma` — add `ClassInvite` model + `Class.invites` back-relation
- `src/app/(faculty)/faculty/classes/[classId]/page.tsx` — add `InviteStudentsModal` to Students tab
- `src/app/(student)/student/StudentNav.tsx` — add Classes link
- `src/app/(student)/student/exams/ExamsClient.tsx` — add optional `emptyMessage` prop

---

## 9. Acceptance Criteria

### Faculty
- [ ] "Invite Students" button appears in the Students tab header.
- [ ] Clicking it opens a modal matching the existing modal style.
- [ ] Modal shows the invite link after the generate call resolves.
- [ ] "Copy" button copies the link and shows a "Copied!" confirmation.
- [ ] "Regenerate invite" revokes the old link and shows the new one without closing the modal.
- [ ] No hyperlink-style visual treatment on any modal action.

### Public join page
- [ ] Valid token shows class name, faculty name, and registration form.
- [ ] Invalid/revoked token shows clean error state with no form.
- [ ] Student number auto-formats as the user types.
- [ ] Client-side validation runs before submit.
- [ ] Successful registration creates account, enrolls in class, logs in, redirects to `/student/classes`.
- [ ] "Sign in and join this class" links to login with encoded `next` param.
- [ ] Logged-in student is auto-joined without seeing the form.
- [ ] Faculty/admin session sees "This link is for students only."

### Student Classes
- [ ] "Classes" appears in student nav between Dashboard and Exams.
- [ ] `/student/classes` shows enrolled classes as clickable cards.
- [ ] Empty state shown when student has no enrollments.
- [ ] `/student/classes/[classId]` shows class-scoped exams via `ExamsClient`.
- [ ] Unenrolled student is redirected to `/student/classes`.
- [ ] Class-scoped empty state shows "No exams available for this class yet."
- [ ] Existing `/student/exams` flat view is unchanged.

### Technical
- [ ] No TypeScript errors.
- [ ] No broken routes.
- [ ] All security checks server-side.
- [ ] Prisma migration included.
- [ ] Duplicate enrollment idempotent.
- [ ] Session cookie set correctly after self-registration.
