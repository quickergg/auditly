# Slice 5: Admin UX Modernization Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Transform the Admin area from read-only CRUD screens into a cohesive management workspace — modal-driven creation and editing, progressive disclosure, visual hierarchy consistency, and lightweight client-side search — without changing the existing routing structure or schema.

**Architecture:** Purely presentational and client-interaction changes plus new API routes. No schema migrations. No new npm packages. Existing routing (`/admin`, `/admin/users`, `/admin/academic-years`) is unchanged. New modal components colocated with their pages. New API routes follow existing `requireRole` + Prisma patterns.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript 5, Tailwind CSS 3, Prisma 5.18, argon2 (Node.js runtime), existing design system (`page-title`, `body-text`, `shadow-card`, `Badge`, `Button`, `Card`).

---

## Scope Summary

| Area | What changes | Files |
|---|---|---|
| 1. Academic Years API | POST create + PATCH activate | `api/academic-years/route.ts`, `api/academic-years/[id]/route.ts` |
| 2. Users API | POST create faculty + PATCH edit faculty/student | `api/users/route.ts`, `api/users/[id]/route.ts` |
| 3. Academic Years page | Create modal, activate button, visual hierarchy | `CreateAcademicYearModal.tsx` (new), `ActivateYearButton.tsx` (new), `academic-years/page.tsx` |
| 4. Users page — Faculty | Add modal, edit modal, client list, visual hierarchy | `FacultyList.tsx` (new), `AddFacultyModal.tsx` (new), `EditFacultyModal.tsx` (new), `users/page.tsx` |
| 5. Users page — Students | Edit modal, client-side search | `EditStudentModal.tsx` (new), `StudentList.tsx` (new), `users/page.tsx` |
| 6. Dashboard visual hierarchy | `page-title`, `body-text`, `Badge` for exam status | `admin/page.tsx` |

---

## Section 1: Academic Years API

### `POST /api/academic-years` (add to existing route.ts)

**Auth:** `requireRole(["ADMIN"])` — only admin can create years.

**Request body:**
```json
{ "label": "AY 2025–2026", "startsOn": "2025-06-01", "endsOn": "2026-05-31", "isActive": false }
```

**Logic:**
1. Validate: `label` required and unique, `startsOn` and `endsOn` required ISO date strings, `endsOn` must be after `startsOn`.
2. If `isActive: true`, wrap in a Prisma transaction: first `updateMany({ where: {}, data: { isActive: false } })`, then `create(...)`.
3. If `isActive` is omitted or false, just `create(...)`.
4. Return `201` with the created year or `400` with `{ error: "..." }`.

**Uniqueness error:** if label already exists, Prisma throws a unique constraint error — catch and return `{ error: "Label already exists." }`.

### `PATCH /api/academic-years/[id]` (new file)

**Auth:** `requireRole(["ADMIN"])`.

**Request body:** `{ "isActive": true }` — only activating is supported via this route (no arbitrary patching).

**Logic:**
1. Validate `isActive === true` is present in body.
2. Prisma transaction:
   - `updateMany({ where: {}, data: { isActive: false } })` — deactivate all
   - `update({ where: { id }, data: { isActive: true } })` — activate the target
3. Return `200` with the updated year or `404` if not found.

---

## Section 2: Users API

### `POST /api/users` (new file)

**Auth:** `requireRole(["ADMIN"])`. Runtime: `nodejs` (argon2).

**Request body (faculty):**
```json
{
  "role": "FACULTY",
  "email": "j.santos@institution.edu",
  "password": "InitialPass123",
  "firstName": "Jose",
  "lastName": "Santos",
  "employeeId": "EMP-001"
}
```

**Logic:**
1. Validate all fields present. `role` must be `"FACULTY"` (student creation not supported via this route).
2. Check email uniqueness; if taken return `{ error: "Email already registered." }`.
3. Check employeeId uniqueness; if taken return `{ error: "Employee ID already in use." }`.
4. `argon2.hash(password)` then Prisma transaction: `user = create(User)`, `create(FacultyProfile, { userId: user.id, ... })`.
5. Return `201` with `{ id, email, firstName, lastName, employeeId }` — no passwordHash.

### `PATCH /api/users/[id]` (new file)

**Auth:** `requireRole(["ADMIN"])`. Runtime: `nodejs`.

**Logic:**
1. Fetch the user by id to determine role. Return `404` if not found.
2. For `FACULTY` role — accepted fields: `firstName`, `lastName`, `employeeId`, `email`. Update `FacultyProfile` and/or `User` as needed. If `email` provided, check uniqueness (excluding current user).
3. For `STUDENT` role — accepted fields: `firstName`, `lastName`, `studentNumber`, `yearLevel`, `email`. Update `StudentProfile` and/or `User`. Check `studentNumber` uniqueness (excluding current). Validate `yearLevel` is integer 1–4.
4. Password is never accepted in this route — silently ignored if present.
5. Return `200` with updated profile data or `400`/`404` with `{ error: "..." }`.

---

## Section 3: Academic Years Page

### `academic-years/page.tsx` changes

- Replace `<h1 className="text-xl font-semibold">` → `<h1 className="page-title">`.
- `CardHeader` becomes `<CardHeader className="flex items-center justify-between">` with `<CreateAcademicYearModal />` in the right slot.
- Replace raw Tailwind status spans with `<Badge variant="success">Active</Badge>` or `<Badge variant="default">Inactive</Badge>`.
- Add a 6th column `Actions` to the table. Render `<ActivateYearButton yearId={y.id} label={y.label} />` when `!y.isActive`; render nothing when `y.isActive` (the green badge is sufficient).

### `CreateAcademicYearModal.tsx` (new — `admin/academic-years/`)

**Trigger:** `+ Create Year` button (indigo, same style as `+ Add Student`).

**Overlay pattern:** identical to `AddStudentModal` — combined ESC + body scroll-lock in one `useEffect`, `onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}` on the overlay div.

**Form fields:**
- Label (`type="text"`, required, placeholder `"e.g. AY 2025–2026"`)
- Starts On (`type="date"`, required)
- Ends On (`type="date"`, required)
- Set as active year (`type="checkbox"`, defaults unchecked)

**Submit:** `POST /api/academic-years`. On success, show `"Created: {label}"` green flash with checkmark icon for 1 500ms then auto-close and `router.refresh()`. On error, show inline message below the submit button.

**Button state:** disabled + "Creating…" during pending.

### `ActivateYearButton.tsx` (new — `admin/academic-years/`)

**Props:** `{ yearId: string; label: string }`.

**Render:** Ghost `sm` button: "Activate". During pending: disabled + "Activating…". On success: `router.refresh()`. On error: inline `text-red-600` message next to the button (replaces the button text briefly).

**No `useRouter` import needed for error state** — just local `error: string | null` state rendered inline.

---

## Section 4: Users Page — Faculty

### `users/page.tsx` faculty changes

- Replace `<h1 className="text-xl font-semibold">` → `<h1 className="page-title">`.
- Faculty `CardHeader` → `<CardHeader className="flex items-center justify-between">`. Right slot: `<AddFacultyModal />`.
- Replace the inline faculty `<Table>` block with `<FacultyList faculty={faculty} />` — a client component that manages editing state and renders the table + edit modal. Pass the full faculty array as a prop.

### `FacultyList.tsx` (new client component — `admin/users/`)

**Props:**
```tsx
type FacultyRow = {
  id: string;       // User.id
  facultyId: string; // FacultyProfile.id
  firstName: string;
  lastName: string;
  employeeId: string;
  email: string;
  joinedAt: string; // pre-formatted date string
};
```

**State:** `editing: FacultyRow | null` — which faculty member's edit modal is open.

**Render:**
1. Table with columns: Name | Employee ID | Email | Joined | Actions.
2. Each row has `className="group"` and a pencil icon Actions button: `opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all`. Clicking sets `editing` to that row's data.
3. Renders `<EditFacultyModal>` when `editing !== null`, passing `onClose={() => setEditing(null)}` and `onSaved={() => { setEditing(null); router.refresh(); }}`.

### `AddFacultyModal.tsx` (new — `admin/users/`)

**Trigger:** `+ Add Faculty` button (indigo) in Faculty CardHeader right slot. Self-contained component with its own trigger button + modal state (same pattern as `AddStudentModal`).

**Overlay pattern:** same as `AddStudentModal`.

**Form fields:**
- First Name (`type="text"`, required)
- Last Name (`type="text"`, required)
- Employee ID (`type="text"`, required, placeholder `"EMP-001"`)
- Email (`type="email"`, required)
- Password (`type="password"`, required)

**Submit:** `POST /api/users` with `role: "FACULTY"`. On success, show `"Added: {lastName}, {firstName}"` green flash for 1 500ms → auto-close + `router.refresh()`. On error, inline message below submit.

### `EditFacultyModal.tsx` (new — `admin/users/`)

**Props:** `{ userId: string; facultyId: string; firstName: string; lastName: string; employeeId: string; email: string; onClose: () => void; onSaved: () => void }`.

**Overlay pattern:** same as other modals. `FacultyList.tsx` (client component) manages `editing: FacultyRow | null` state — when non-null, renders the modal; when null, hides it.

**Form fields** (pre-filled from props):
- First Name
- Last Name
- Employee ID
- Email
- *Password is intentionally absent*

**Submit:** `PATCH /api/users/[userId]` with the edited fields. On success: call `onSaved()` which calls `router.refresh()` and sets `editingFaculty` to null. On error: inline message below save button.

**Heading:** `"Edit Faculty · {lastName}, {firstName}"` with close ✕ button.

**Button label:** "Save changes" → "Saving…" during pending.

---

## Section 5: Users Page — Students

### `StudentList.tsx` (new client component — `admin/users/`)

**Props:**
```tsx
type StudentRow = {
  id: string; // User.id
  studentId: string; // StudentProfile.id
  firstName: string;
  lastName: string;
  studentNumber: string;
  yearLevel: number;
  email: string;
  joinedAt: string; // pre-formatted date string
};
```

**State:** `query: string` (search input), `editing: StudentRow | null` (which student's edit modal is open).

**Render:**
1. Search input above the table: `<input type="search" placeholder="Search by name or student number…" …/>` — plain Tailwind, no Label needed (standalone search bar).
2. Filter: `students.filter(s => [s.lastName, s.firstName, s.studentNumber].join(" ").toLowerCase().includes(query.toLowerCase()))`.
3. Table with columns: Name | Student # | Year | Email | Joined | Actions.
4. Each row has a pencil icon Actions button (same hover-reveal pattern as faculty).
5. Renders `<EditStudentModal>` when `editing !== null`.

### `EditStudentModal.tsx` (new — `admin/users/`)

**Props:** `{ userId: string; studentId: string; firstName: string; lastName: string; studentNumber: string; yearLevel: number; email: string; onClose: () => void; onSaved: () => void }`.

**Form fields** (pre-filled):
- First Name
- Last Name
- Student Number
- Year Level (`type="number"`, min=1, max=4)
- Email

**Submit:** `PATCH /api/users/[userId]`. On success: call `onSaved()`. On error: inline.

**Heading:** `"Edit Student · {lastName}, {firstName}"`.

---

## Section 6: Dashboard Visual Hierarchy

### `admin/page.tsx` changes

- Replace `<h1 className="text-xl font-semibold">Admin Dashboard</h1>` → `<h1 className="page-title">Admin Dashboard</h1>`.
- Replace `<p className="text-sm text-slate-500">Active year: {activeYear.label}</p>` → `<p className="body-text">Active year: {activeYear.label}</p>`.
- In "Recent Exams": replace raw Tailwind `className={...}` status span with `<Badge variant={statusVariant[e.status]}>` using:
  ```tsx
  const statusVariant = { PUBLISHED: "success", CLOSED: "default", DRAFT: "warning" } as const;
  ```
  Import `Badge` from `@/components/ui/Badge`.

---

## Files Created / Modified

| Action | Path |
|---|---|
| **Create** | `src/app/(admin)/admin/academic-years/CreateAcademicYearModal.tsx` |
| **Create** | `src/app/(admin)/admin/academic-years/ActivateYearButton.tsx` |
| **Create** | `src/app/(admin)/admin/users/FacultyList.tsx` |
| **Create** | `src/app/(admin)/admin/users/AddFacultyModal.tsx` |
| **Create** | `src/app/(admin)/admin/users/EditFacultyModal.tsx` |
| **Create** | `src/app/(admin)/admin/users/EditStudentModal.tsx` |
| **Create** | `src/app/(admin)/admin/users/StudentList.tsx` |
| **Modify** | `src/app/(admin)/admin/academic-years/page.tsx` |
| **Modify** | `src/app/(admin)/admin/users/page.tsx` |
| **Modify** | `src/app/(admin)/admin/page.tsx` |
| **Modify** | `src/app/api/academic-years/route.ts` |
| **Create** | `src/app/api/academic-years/[id]/route.ts` |
| **Create** | `src/app/api/users/route.ts` |
| **Create** | `src/app/api/users/[id]/route.ts` |

---

## Constraints

- No schema migrations — all fields edited/created exist in the current Prisma schema.
- No new npm packages.
- Student creation remains exclusively with faculty via `AddStudentForm` — no admin student creation route.
- Password is never editable through the edit modals — only settable at creation time.
- `argon2` used for password hashing on `POST /api/users` — route must declare `export const runtime = "nodejs"`.
- All new API routes use `requireRole(["ADMIN"])` from `@/lib/rbac`.
- `correctChoice` / answer keys are never touched — admin has no access to exam content.
- Build must pass (`tsc --noEmit` + `next build`) after all changes.
