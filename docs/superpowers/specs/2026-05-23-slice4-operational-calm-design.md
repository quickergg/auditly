# Slice 4: Operational Calm — Faculty UX Refinement Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reduce visual noise, eliminate friction, and standardise interaction patterns across all faculty-facing screens so the platform feels calm, fast, and intentionally designed for repetitive academic workflows.

**Architecture:** Purely presentational and client-interaction changes. No new API routes, no schema migrations. All changes are targeted edits to existing files plus two new component files (`AddStudentModal.tsx`, `SubmitConfirmModal.tsx`). No existing APIs are modified.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript 5, Tailwind CSS 3, existing design system (`page-title`, `body-text`, `shadow-card`, `Badge`, `Button`, `Card`).

---

## Scope Summary

Four cohesive improvement areas, all in a single slice:

| Area | What changes | Files |
|---|---|---|
| 1. Progressive disclosure | AddStudentForm → modal | `AddStudentModal.tsx` (new), `AddStudentForm.tsx`, `classes/[classId]/page.tsx` |
| 2. QE row collapse | Choice column → single letter at rest, expand on row focus | `QuestionsEditor.tsx` |
| 3. Interaction feedback | FeedbackForm success state, replace confirm() with modal | `SubmitConfirmModal.tsx` (new), `AnswerGrid.tsx`, `FeedbackForm.tsx` |
| 4. Visual hierarchy | Heading/breadcrumb standardisation, Badge component, password field fix | `attempts/[attemptId]/page.tsx`, `roster/page.tsx`, `classes/[classId]/page.tsx` |

---

## Section 1: Progressive Disclosure — AddStudentForm → Modal

### Problem
`AddStudentForm` (6 fields) is permanently embedded at the top of the Students card on `/faculty/classes/[classId]`, above the roster. Faculty visiting the page to scan which students are enrolled must scroll past an always-visible empty form. The form visually competes with the roster — the primary content.

### Design

**`AddStudentModal.tsx`** (new, client component)
- Trigger: `+ Add Student` button (indigo, size `sm`) placed in the `CardHeader` right slot.
- Overlay: same pattern as `NewClassModal` — fixed inset-0 backdrop, `animate-in` panel, ESC handler, outside-click via `mousedown` on backdrop, body scroll-lock on mount.
- Content: `AddStudentForm` rendered inside the modal panel with a modal-appropriate heading ("Add Student") and close × button.
- Success state: after successful submit, the modal body briefly shows a green confirmation ("Added: {lastName}, {firstName}") for 1 500 ms before auto-closing via `onSuccess`. `router.refresh()` is called from `AddStudentForm.onSuccess`.
- Error state: inline below the submit button, same pattern as `NewClassForm`.

**`AddStudentForm.tsx`** changes
- Add `onSuccess?: (name: string) => void` prop — called with `"${lastName}, ${firstName}"` after successful POST.
- Switch password field to `type="password"` (currently `type="text"` — a security/UX bug).
- Remove `router.refresh()` from inside the form — the parent modal handles the success callback instead. Keep `router.refresh()` inside `onSuccess` so non-modal usage still works if needed.

**`classes/[classId]/page.tsx`** changes
- Remove `<AddStudentForm classId={klass.id} />` from `CardBody`.
- Import and render `<AddStudentModal classId={klass.id} />` which includes the trigger button.
- Move the trigger button into the `CardHeader` right slot (`<CardHeader className="flex items-center justify-between">`).
- The roster table becomes the sole content of `CardBody`.

**No other embedded forms need conversion.** `NewExamForm` is appropriately on its own dedicated page. `FeedbackForm` is the sole contextual action on the attempt view after scoring.

---

## Section 2: QuestionsEditor — Row Collapse Pattern

### Problem
Five A–E choice pills are always visible per row, filling a wide column with mostly-unselected chrome. The drag handle, topic column, and ⋯ menu are all equally high-contrast at rest. All UI elements compete equally for faculty attention during long encoding sessions.

### Design

**Choice column — collapse to single letter at rest (Option A)**
- At rest: the "Choices" column shows only the selected answer as a single filled pill (e.g. `C` in indigo). If no answer is selected, shows a subtle `—` in slate-300.
- On row focus (`focusedRow === rowIndex`): the row expands inline — the single pill is replaced by the full A–E row (same pills as currently implemented: selected = indigo filled, others = slate outline). Clicking away from the row collapses it back.
- `focusedRow` state: `number | null`. Set on row click (`onClick={() => setFocusedRow(idx)}`). Clicking a different row shifts focus. Clicking outside the table clears it (`useEffect` + `mousedown` on document).
- The "Edit choices" modal (opened via ⋯ → "Edit choices") remains for cases where focus-inline is insufficient (e.g. reading existing choice text).

**Hover-reveal chrome**
- Drag handle (`⠿`): `text-transparent group-hover:text-slate-300 transition-colors` — invisible at rest, subtle on row hover.
- ⋯ overflow menu icon: `opacity-0 group-hover:opacity-100 transition-opacity` — invisible at rest, appears on hover.
- Add `group` class to each `<tr>` equivalent wrapper (since we use a CSS grid, add `group` to the row `div`).

**Topic column — quiet at rest**
- Topic text: `text-slate-300` at rest, `group-hover:text-slate-500` on row hover. Same transition.
- Empty topic: shows nothing (no `—` placeholder needed at rest — the column is already quiet).

**Column layout change**
- Remove the "Correct Text" column (the full text of the correct choice). This was added as a readability aid but with the collapse pattern the selected letter pill is sufficient — faculty know their own content. The "Edit choices" modal shows all text anyway.
- New grid: `20px 44px 1fr 48px 120px 20px` (drag | # | prompt | answer | topic | ⋯).

---

## Section 3: Interaction Feedback

### Problem areas identified

| Location | Issue |
|---|---|
| `AnswerGrid` submit | Uses browser `confirm()` — jarring, visually inconsistent with the rest of the platform |
| `FeedbackForm` | No visible success state after PUT — faculty don't know if their feedback saved |
| `AddStudentForm` | Clears fields silently — no confirmation that the student was actually added |

### Design

**`SubmitConfirmModal.tsx`** (new, client component)
- A focused inline modal (not browser `confirm()`).
- Props: `open: boolean`, `onConfirm: () => void`, `onCancel: () => void`, `blankCount: number`, `totalItems: number`.
- Content: if `blankCount > 0`, shows amber warning ("X answers left blank — blank answers score 0"). Always shows "Scoring is final and cannot be undone." Two buttons: "Submit & Score" (indigo primary), "Go back" (ghost).
- Used by `AnswerGrid` in place of `confirm()`. `AnswerGrid` manages `confirmOpen: boolean` state.
- Also used by `InlineAnswerPanel` if it has a similar confirm pattern.

**`FeedbackForm.tsx`** success state
- After successful PUT, set `saved: boolean = true`. Show an inline `"Saved ✓"` badge (green, `text-xs font-medium`) next to the save button.
- After 3 000 ms, reset `saved` to `false` (the badge fades out via `transition-opacity`).
- Error state already exists — no change needed there.
- Button label: while `pending`, show "Saving…" and `disabled`. This already exists — verify it's wired.

**`AddStudentModal`** success feedback
- Handled in Section 1: modal shows `"Added: {name}"` in green for 1 500 ms before auto-closing. Faculty see explicit confirmation before the modal disappears.

**General async button standard (verify, not necessarily change)**
- All async form buttons should follow: disabled + label changes to "Saving…" / "Submitting…" during pending, error shown inline below the button. Audit `AnswerGrid`, `FeedbackForm`, `AddStudentForm` against this standard during implementation — fix any that don't match.

---

## Section 4: Visual Hierarchy Standardisation

### Problem
Several faculty pages were built in earlier slices before the design system stabilised. They use raw Tailwind utility classes for headings and back-links instead of the `page-title` / `body-text` / breadcrumb patterns now used by newer pages like the exam detail and results pages.

### Design

**`attempts/[attemptId]/page.tsx`**
- Replace `<h1 className="text-xl font-semibold">` → `<h1 className="page-title">`.
- Replace back-link `<Link className="text-sm text-slate-500 hover:underline">← Roster</Link>` with the breadcrumb pattern used on the exam detail page:
  ```tsx
  <div className="flex items-center gap-2 text-sm">
    <Link href={`/faculty/exams/${attempt.examId}/roster`} className="text-slate-400 hover:text-slate-600 transition-colors">Roster</Link>
    <span className="text-slate-300">/</span>
    <span className="text-slate-600 font-medium">{attempt.student.lastName}, {attempt.student.firstName}</span>
  </div>
  ```
- Student meta line: add `className="body-text"` to the `<p>`.

**`roster/page.tsx`**
- Replace `<h1 className="text-xl font-semibold">Roster & Answer Entry</h1>` → `<h1 className="page-title">Roster &amp; Answer Entry</h1>`.
- Replace back-link `<Link className="text-sm text-slate-500 hover:underline">← {exam.class.name} / {exam.title}</Link>` with the breadcrumb pattern:
  ```tsx
  <div className="flex items-center gap-2 text-sm">
    <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
    <span className="text-slate-300">/</span>
    <Link href={`/faculty/exams/${exam.id}`} className="text-slate-400 hover:text-slate-600 transition-colors">{exam.title}</Link>
    <span className="text-slate-300">/</span>
    <span className="text-slate-600 font-medium">Roster</span>
  </div>
  ```
- Subtitle `<p>` → add `className="body-text"`.

**`classes/[classId]/page.tsx`** — exam status chips
- The exam list currently uses raw Tailwind className strings for status badges:
  ```tsx
  className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${ex.status === "PUBLISHED" ? "bg-green-100 text-green-800" : ...}`}
  ```
- Replace with `<Badge variant={statusVariant[ex.status]}>` using the same `statusVariant` map already used in the exam detail page.
- Import `Badge` at the top of the file.

**`AddStudentForm.tsx`** — password field
- Change `type="text"` → `type="password"`. (Covered in Section 1 but listed here for completeness.)

---

## Files Created / Modified

| Action | Path |
|---|---|
| **Create** | `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx` |
| **Create** | `src/components/SubmitConfirmModal.tsx` |
| **Modify** | `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx` |
| **Modify** | `src/app/(faculty)/faculty/classes/[classId]/page.tsx` |
| **Modify** | `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` |
| **Modify** | `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx` |
| **Modify** | `src/app/(faculty)/faculty/attempts/[attemptId]/FeedbackForm.tsx` |
| **Modify** | `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` |
| **Modify** | `src/app/(faculty)/faculty/exams/[examId]/roster/page.tsx` |

---

## Constraints (preserved throughout)

- No new API routes — all changes are purely client-side or page-level presentational.
- No schema migrations.
- No new npm packages.
- `QuestionsEditor` save API (`POST /api/exams/[id]/questions`) and all existing APIs untouched.
- `AnswerGrid` keyboard navigation (A–E keys, arrows) preserved and unaffected by the confirm modal change.
- `correctChoice` is never exposed to student views — this spec does not touch any student-facing files.
- Build must pass (`tsc --noEmit` + `next build`) after all changes.
