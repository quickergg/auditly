# Slice 7A: Workflow Corrections — Design Spec

**Date:** 2026-05-25
**Status:** Approved

---

## Goal

Three targeted improvements to daily faculty workflow quality:
1. `AddStudentModal` — email optional, student number auto-format mask, wider layout
2. `QuestionsEditor` — click-to-cycle answer key (replaces dropdown)
3. `AnswerGrid` — letter color identity + correct/incorrect state indicators for faculty review

No schema changes. No new API routes. No new pages.

---

## Constraints

- Do not expose `correctChoice` to student-facing pages — only pass it from the faculty attempt page server component
- Preserve passing `tsc --noEmit` and `next build`
- Do not refactor working components beyond what each feature requires
- All color additions must use Tailwind utility classes only (no arbitrary values)

---

## Feature 1: AddStudentModal — Email Optional + Student Number Mask

### Files

- `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx` — main changes
- `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx` — widen modal

### Modal width

Change `max-w-lg` → `max-w-xl` in `AddStudentModal.tsx`. No other modal changes.

### Form layout

Replace the current 6-column single-row grid with a structured 2-column layout:

```
Row 1: [Student Number (col-span-1)] [Year Level (col-span-1)]
Row 2: [First Name    (col-span-1)] [Last Name  (col-span-1)]
Row 3: [Email — optional            (col-span-2)]
Row 4: [Password                    (col-span-2)]
Row 5: [Submit button + error       (col-span-2)]
```

Grid: `grid grid-cols-2 gap-4`

### Email field

- Remove `required` attribute
- Keep `type="email"` for browser format hints when filled
- Update label to `Email (optional)`
- API already accepts empty/absent email — no backend change needed

### Student number mask

Replace the plain `<Input>` with a custom controlled mask input. The mask logic lives entirely in `AddStudentForm.tsx` — no new component needed.

**Format:** `YYYY-XXXXX-LQ-0`
- `YYYY` = 4-digit year (user-typed)
- `XXXXX` = 5-digit ID number (user-typed)
- `-LQ-0` = auto-appended literal suffix
- User types exactly **9 digits**; everything else is auto-inserted

**Mask function:**

```ts
function formatStudentNumber(raw: string): string {
  // Strip all non-digits, keep first 9
  const digits = raw.replace(/\D/g, "").slice(0, 9);
  if (digits.length === 0) return "";
  if (digits.length <= 4) return digits;
  if (digits.length < 9) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  // Exactly 9 digits — complete format
  return `${digits.slice(0, 4)}-${digits.slice(4, 9)}-LQ-0`;
}
```

**Input handler:** On `onChange`, extract digits from `e.target.value`, pass through `formatStudentNumber`, store result in `form.studentNumber`.

**Validation:** The field remains `required`. An inline helper text below the input reads `Format: 2025-12345-LQ-0` in `text-xs text-slate-400`. No inline error on incomplete input — the browser's required check on submit prevents submission if the field is empty. If the user has typed a partial number and submits, the API will return an error (uniqueness check on malformed input); a client-side pre-submit check validates that `form.studentNumber` matches `/^\d{4}-\d{5}-LQ-0$/` before calling `fetch`, showing an inline error `"Invalid format — must be YYYY-XXXXX-LQ-0"` if it doesn't match.

**Cursor position:** On `onChange`, set `inputRef.current.setSelectionRange(len, len)` after formatting so the cursor stays at the end of the typed portion.

---

## Feature 2: QuestionsEditor — Click-to-Cycle Answer Key

### File

- `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

### What is removed

- `openDropdown: number | null` state
- `dropdownRef: useRef<HTMLDivElement | null>`
- `useEffect` that listened for outside clicks and Escape to close the dropdown (lines ~59–75)
- The dropdown panel JSX (`openDropdown === globalIdx && <div ...>` block, ~20 lines)
- The chevron/caret SVG inside the answer button

### What is added

A single `onClick` cycle handler on the answer button:

```ts
function cycleAnswer(globalIdx: number, current: Choice) {
  const next = CHOICES[(CHOICES.indexOf(current) + 1) % CHOICES.length];
  update(globalIdx, { correctChoice: next });
}
```

### Updated answer button

```tsx
<button
  type="button"
  disabled={readOnly}
  onClick={() => cycleAnswer(globalIdx, q.correctChoice)}
  title={readOnly ? undefined : "Click to cycle answer"}
  className={`inline-flex items-center justify-center w-8 h-6 rounded text-[11px] font-bold transition-colors disabled:cursor-default ${
    hasContent
      ? "bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
      : "bg-slate-100 text-slate-300 cursor-default"
  }`}
>
  {hasContent ? q.correctChoice : "—"}
</button>
```

- No dropdown, no external click listener, no ref
- Keyboard: `Enter`/`Space` on the focused button triggers cycle (native button behavior)
- `readOnly` disables the button and prevents cycling
- When the row has no content (`!hasContent`), clicking does nothing meaningful — `cycleAnswer` still runs but the row was blank anyway; this is acceptable

### Net change

~40 lines removed, ~8 lines added. Net negative LOC.

---

## Feature 3: AnswerGrid — Letter Color Identity + Review State Indicators

### Files

- `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx` — add prop + color rendering
- `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` — pass `correctChoices` down

### Letter color palette (Tailwind classes)

Applied to answer bubbles consistently — during both entry and review:

| Letter | Background | Text |
|---|---|---|
| A | `bg-sky-100` | `text-sky-700` |
| B | `bg-violet-100` | `text-violet-700` |
| C | `bg-amber-100` | `text-amber-700` |
| D | `bg-emerald-100` | `text-emerald-700` |
| E | `bg-rose-100` | `text-rose-700` |

When no answer is selected / blank: `bg-slate-100 text-slate-400` (unchanged from current).

### New prop

```ts
correctChoices?: Record<string, string> // questionId → "A"|"B"|"C"|"D"|"E"
```

Added to the `AnswerGrid` props interface. When absent, color identity is applied to selected bubbles; no review state indicators are shown.

### Color identity in entry mode (IN_PROGRESS)

When a bubble is selected (filled/chosen), apply the letter's color palette. When unselected, keep slate. This makes the color identity visible during entry so faculty get familiar with the language before auditing.

### Review state indicators (submitted + correctChoices present)

For each question row, compute the state from `chosen` and `correctChoices[questionId]`:

| State | Condition | Visual |
|---|---|---|
| **Correct selection** | `chosen === correct` | Letter color bg + `ring-2 ring-green-500` |
| **Incorrect selection** | `chosen !== correct && chosen !== null` | Letter color bg + `ring-2 ring-red-500` + correct-answer badge |
| **Missed correct** | `chosen === null` (blank) | `bg-{letter}-50 ring-2 ring-dashed ring-green-400 text-{letter}-400` |
| **Blank / unchosen non-correct** | `chosen === null`, not correct | `bg-slate-100 text-slate-300` (unchanged) |

**Correct-answer badge** (shown below incorrect selection bubble):

```tsx
{state === "incorrect" && (
  <span className="text-[9px] text-slate-500 mt-0.5">→ {correct}</span>
)}
```

The badge is small and non-intrusive — a single line below the bubble showing the correct letter.

### Helper function

```ts
type ReviewState = "correct" | "incorrect" | "missed" | "blank";

function getReviewState(
  chosen: string | null,
  correct: string | undefined
): ReviewState {
  if (!correct) return "blank";
  if (chosen === correct) return "correct";
  if (chosen !== null) return "incorrect";
  // chosen is null — check if this bubble IS the correct answer
  return "missed"; // only relevant when rendering the correct bubble
}
```

### Passing correctChoices from the attempt page

In `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`:

The page already includes `attempt.exam.questions` with `correctChoice`. Add:

```ts
const correctChoices = attempt.status === "SUBMITTED"
  ? Object.fromEntries(
      attempt.exam.questions.map((q) => [q.id, q.correctChoice])
    )
  : undefined;
```

Pass to `<AnswerGrid>`:

```tsx
<AnswerGrid
  attemptId={attempt.id}
  submitted={attempt.status === "SUBMITTED"}
  score={attempt.score}
  percent={attempt.percent}
  passed={attempt.passed}
  initial={grid}
  correctChoices={correctChoices}
/>
```

`correctChoices` is `undefined` for IN_PROGRESS attempts — no answer keys reach the client in that case.

### Security note

`correctChoice` is fetched in the faculty attempt page (`src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`) which already verifies `attempt.exam.class.facultyId === user.facultyId`. The student attempt detail page (`src/app/(student)/student/attempts/[attemptId]/page.tsx`) uses a separate API that explicitly excludes `correctChoice` — no change needed there.

---

## Files Changed Summary

| File | Change |
|---|---|
| `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx` | `max-w-lg` → `max-w-xl` |
| `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx` | Email optional, student number mask, 2-col layout |
| `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` | Remove dropdown state machine, add cycle handler |
| `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx` | Add `correctChoices` prop, letter colors, review indicators |
| `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` | Build and pass `correctChoices` |

---

## Success Criteria

1. `tsc --noEmit` passes with no errors
2. `next build` completes successfully
3. Student number input auto-formats as the user types 9 digits → `YYYY-XXXXX-LQ-0`
4. Submitting with a partial student number shows an inline error before API call
5. Email field accepts empty/blank without error
6. Answer key cycles A→B→C→D→E→A on single click; no dropdown appears
7. In the faculty attempt review (submitted state), correct answers show green rings, wrong answers show red rings with `→ X` badge, missed correct answers show dashed green rings
8. Letter colors (sky/violet/amber/emerald/rose) are consistent between entry and review modes
9. Student-facing pages show no answer key data
