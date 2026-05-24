# Slice 7A: Workflow Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three targeted faculty workflow improvements — email-optional student form with student number auto-mask, click-to-cycle answer key in the questions editor, and letter-color identity plus review state indicators in the answer grid.

**Architecture:** All changes are confined to existing client components. No new files, no schema changes, no new API routes. The `correctChoices` prop on `AnswerGrid` is optional and only populated from the faculty-only server component, preserving the security boundary that prevents answer key exposure to student pages.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript 5, Tailwind CSS 3, Prisma 5 (SQLite)

---

## File Structure

| File | Role | Change |
|---|---|---|
| `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx` | Modal shell | `max-w-lg` → `max-w-xl` only |
| `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx` | Form logic | Mask, email-optional, 2-col layout |
| `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx` | Question table | Remove dropdown, add cycle handler |
| `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx` | Answer bubbles | `correctChoices` prop, letter colors, review states |
| `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx` | Faculty attempt page | Build and pass `correctChoices` |

---

## Task 1: AddStudentModal + AddStudentForm

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/[classId]/AddStudentModal.tsx`
- Modify: `src/app/(faculty)/faculty/classes/[classId]/AddStudentForm.tsx`

### Context

The current form is a 6-column single-row grid with a plain student number input and required email. We are widening the modal, restructuring the form to a proper 2-column layout, making email optional, and replacing the plain student number `<Input>` with a controlled mask input that auto-formats 9 typed digits into `YYYY-XXXXX-LQ-0`.

The mask function strips non-digits, clamps to 9 digits, and formats progressively:
- 0 digits → empty string
- 1–4 digits → digits only
- 5–8 digits → `YYYY-XXXXX` partial (no suffix)
- Exactly 9 digits → `YYYY-XXXXX-LQ-0` (complete)

A pre-submit check validates the full format before hitting the API.

---

- [ ] **Step 1: Widen the modal**

In `AddStudentModal.tsx`, change `max-w-lg` to `max-w-xl` on line 51:

```tsx
// BEFORE (line 51):
<div className="w-full max-w-lg bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">

// AFTER:
<div className="w-full max-w-xl bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
```

No other changes to `AddStudentModal.tsx`.

- [ ] **Step 2: Rewrite AddStudentForm.tsx**

Replace the entire file content with:

```tsx
"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

function formatStudentNumber(raw: string): string {
  // Strip all non-digits, keep first 9
  const digits = raw.replace(/\D/g, "").slice(0, 9);
  if (digits.length === 0) return "";
  if (digits.length <= 4) return digits;
  if (digits.length < 9) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  // Exactly 9 digits — complete format
  return `${digits.slice(0, 4)}-${digits.slice(4, 9)}-LQ-0`;
}

export function AddStudentForm({
  classId,
  onSuccess,
}: {
  classId: string;
  onSuccess?: (name: string) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: "", lastName: "", studentNumber: "",
    yearLevel: "4", email: "", password: "password123",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const snRef = useRef<HTMLInputElement>(null);

  function set(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [k]: e.target.value }));
  }

  function handleStudentNumber(e: React.ChangeEvent<HTMLInputElement>) {
    const formatted = formatStudentNumber(e.target.value);
    setForm((prev) => ({ ...prev, studentNumber: formatted }));
    // Keep cursor at end after formatting
    requestAnimationFrame(() => {
      const len = formatted.length;
      snRef.current?.setSelectionRange(len, len);
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Pre-submit format validation
    if (!/^\d{4}-\d{5}-LQ-0$/.test(form.studentNumber)) {
      setError("Invalid format — must be YYYY-XXXXX-LQ-0");
      return;
    }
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
    const name = `${form.lastName}, ${form.firstName}`;
    setForm((prev) => ({
      ...prev,
      firstName: "", lastName: "", studentNumber: "", email: "",
    }));
    if (onSuccess) {
      onSuccess(name);
    } else {
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4">
      {/* Row 1: Student Number + Year Level */}
      <div>
        <Label htmlFor="sn">Student #</Label>
        <input
          ref={snRef}
          id="sn"
          value={form.studentNumber}
          onChange={handleStudentNumber}
          required
          placeholder="2025-12345-LQ-0"
          className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm shadow-xs transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <p className="mt-1 text-xs text-slate-400">Format: 2025-12345-LQ-0</p>
      </div>
      <div>
        <Label htmlFor="yl">Year Level</Label>
        <Input id="yl" type="number" min={1} max={6} value={form.yearLevel} onChange={set("yearLevel")} required />
      </div>

      {/* Row 2: First Name + Last Name */}
      <div>
        <Label htmlFor="fn">First Name</Label>
        <Input id="fn" value={form.firstName} onChange={set("firstName")} required />
      </div>
      <div>
        <Label htmlFor="ln">Last Name</Label>
        <Input id="ln" value={form.lastName} onChange={set("lastName")} required />
      </div>

      {/* Row 3: Email (optional) — full width */}
      <div className="col-span-2">
        <Label htmlFor="em">Email (optional)</Label>
        <Input id="em" type="email" value={form.email} onChange={set("email")} />
      </div>

      {/* Row 4: Password — full width */}
      <div className="col-span-2">
        <Label htmlFor="pw">Password</Label>
        <Input id="pw" type="password" value={form.password} onChange={set("password")} required />
      </div>

      {/* Row 5: Submit + error — full width */}
      <div className="col-span-2 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add student"}</Button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
```

- [ ] **Step 3: Verify TypeScript passes**

Run from the project root:
```bash
npx tsc --noEmit
```
Expected: no errors. If you see errors about `Input` className props or ref types, check that the native `<input>` styling matches the existing `Input` component's class string (copy it from `src/components/ui/Input.tsx` if needed).

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/classes/\[classId\]/AddStudentModal.tsx
git add src/app/\(faculty\)/faculty/classes/\[classId\]/AddStudentForm.tsx
git commit -m "feat: AddStudentModal wider layout, email optional, student number mask"
```

---

## Task 2: QuestionsEditor — Click-to-Cycle Answer Key

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/questions/QuestionsEditor.tsx`

### Context

The current answer column uses a dropdown with outside-click detection. We are removing the entire dropdown state machine (`openDropdown` state, `dropdownRef`, the `useEffect` that listens for mousedown/Escape, the dropdown panel JSX, and the chevron SVG) and replacing the button's `onClick` with a single `cycleAnswer` call. The button otherwise keeps its visual appearance.

Net change: ~40 lines removed, ~8 lines added.

---

- [ ] **Step 1: Remove dropdown state and effect**

Remove these lines from `QuestionsEditor.tsx`:

```tsx
// REMOVE these lines (currently around lines 56–75):
  // ── Answer dropdown ────────────────────────────────────────────
  const [openDropdown, setOpenDropdown] = useState<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (openDropdown === null) return;
    function onMouseDown(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenDropdown(null);
    }
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openDropdown]);
```

- [ ] **Step 2: Add cycleAnswer function**

Add this function in the `// ── Helpers ──` section, directly after the `update` function (around line 165 before removal):

```tsx
  function cycleAnswer(globalIdx: number, current: Choice) {
    const next = CHOICES[(CHOICES.indexOf(current) + 1) % CHOICES.length];
    update(globalIdx, { correctChoice: next });
  }
```

- [ ] **Step 3: Replace the answer button JSX**

Find the answer column block in the row renderer. Replace the entire `<div className="relative" ...>` answer column (including the dropdown panel) with:

```tsx
                {/* Answer column — click-to-cycle */}
                <div onClick={(e) => e.stopPropagation()}>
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
                </div>
```

Note: The old block starts with `<div className="relative" onClick={(e) => e.stopPropagation()}>` and ends after the closing `</div>` of the dropdown panel. Replace the entire thing with the block above.

- [ ] **Step 4: Clean up unused imports**

The `dropdownRef` removal means `useRef` may still be used (for `menuRef`, `bulkRef`, `dragIdxRef`). Check the import line — `useRef` should remain. Only remove `useRef` if it is truly unused after this change. `useEffect` is still used for `menuFor` and `bulkOpen` — keep it.

After editing, verify the import line looks like:
```tsx
import { useEffect, useMemo, useRef, useState } from "react";
```
(unchanged — all four are still used)

- [ ] **Step 5: Verify TypeScript passes**

```bash
npx tsc --noEmit
```
Expected: no errors. Common issue: if `openDropdown` is still referenced somewhere (e.g., in JSX you didn't find), TypeScript will complain about an undeclared variable.

- [ ] **Step 6: Commit**

```bash
git add src/app/\(faculty\)/faculty/exams/\[examId\]/questions/QuestionsEditor.tsx
git commit -m "feat: QuestionsEditor click-to-cycle answer key, remove dropdown state machine"
```

---

## Task 3: AnswerGrid — Letter Colors + Review State Indicators

**Files:**
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/AnswerGrid.tsx`
- Modify: `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`

### Context

We are adding a `correctChoices?: Record<string, string>` prop to `AnswerGrid`. When absent, letter colors are still applied to selected bubbles (entry mode). When present and `submitted === true`, review state indicators are shown: green ring for correct, red ring + badge for incorrect, dashed green ring for missed correct.

The security boundary: `correctChoices` is only populated in `page.tsx` (faculty-only server component) for `SUBMITTED` attempts. For `IN_PROGRESS` attempts it is `undefined`. The student attempt page is untouched.

Letter color palette (Tailwind, no arbitrary values):

| Letter | Selected bg | Selected text |
|---|---|---|
| A | `bg-sky-100` | `text-sky-700` |
| B | `bg-violet-100` | `text-violet-700` |
| C | `bg-amber-100` | `text-amber-700` |
| D | `bg-emerald-100` | `text-emerald-700` |
| E | `bg-rose-100` | `text-rose-700` |

Unselected / blank: `bg-white border-slate-300 text-slate-700` (current hover state removed when in review mode for unselected non-correct).

---

- [ ] **Step 1: Update AnswerGrid.tsx — add types, helpers, and prop**

Replace the type block and component signature at the top of `AnswerGrid.tsx`:

```tsx
// BEFORE:
type Choice = "A" | "B" | "C" | "D" | "E";
type Cell = { questionId: string; number: number; chosen: Choice | null };
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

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
```

```tsx
// AFTER:
type Choice = "A" | "B" | "C" | "D" | "E";
type Cell = { questionId: string; number: number; chosen: Choice | null };
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

type ReviewState = "correct" | "incorrect" | "missed" | "blank";

function getReviewState(
  chosen: string | null,
  correct: string | undefined,
  thisBubble: string
): ReviewState {
  if (!correct) return "blank";
  if (chosen === correct && thisBubble === correct) return "correct";
  if (chosen !== null && chosen !== correct && thisBubble === chosen) return "incorrect";
  if (chosen === null && thisBubble === correct) return "missed";
  return "blank";
}

const LETTER_COLOR: Record<Choice, { bg: string; text: string; bgLight: string; textLight: string }> = {
  A: { bg: "bg-sky-100",     text: "text-sky-700",     bgLight: "bg-sky-50",     textLight: "text-sky-400" },
  B: { bg: "bg-violet-100",  text: "text-violet-700",  bgLight: "bg-violet-50",  textLight: "text-violet-400" },
  C: { bg: "bg-amber-100",   text: "text-amber-700",   bgLight: "bg-amber-50",   textLight: "text-amber-400" },
  D: { bg: "bg-emerald-100", text: "text-emerald-700", bgLight: "bg-emerald-50", textLight: "text-emerald-400" },
  E: { bg: "bg-rose-100",    text: "text-rose-700",    bgLight: "bg-rose-50",    textLight: "text-rose-400" },
};

export function AnswerGrid({
  attemptId, submitted, score, percent, passed, initial, correctChoices,
}: {
  attemptId: string;
  submitted: boolean;
  score: number | null;
  percent: number | null;
  passed: boolean | null;
  initial: Cell[];
  correctChoices?: Record<string, string>;
}) {
```

- [ ] **Step 2: Replace the answer bubble rendering inside the row map**

Find the `{CHOICES.map((c) => (` block inside the rows renderer and replace just that section (the per-bubble button) along with the row's wrapping structure. The current bubble renders a plain black/white selected state. Replace it with the color-aware version.

The current per-bubble button block to replace:
```tsx
              {CHOICES.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={submitted}
                  onClick={(e) => { e.stopPropagation(); pick(idx, c); if (idx < rows.length - 1) setActive(idx + 1); }}
                  className={`w-8 h-8 rounded-full border text-xs font-medium transition-colors
                    ${r.chosen === c
                      ? "bg-slate-900 text-white border-slate-900"
                      : "border-slate-300 text-slate-700 hover:bg-slate-100"}
                    disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  {c}
                </button>
              ))}
```

Replace with:
```tsx
              {CHOICES.map((c) => {
                const correct = correctChoices?.[r.questionId];
                const inReview = submitted && correctChoices !== undefined;
                const state = inReview ? getReviewState(r.chosen, correct, c) : "blank";
                const lc = LETTER_COLOR[c as Choice];
                const isSelected = r.chosen === c;

                // Compute bubble classes
                let bubbleClass = "w-8 h-8 rounded-full border text-xs font-medium transition-colors disabled:cursor-not-allowed";

                if (inReview) {
                  if (state === "correct") {
                    bubbleClass += ` ${lc.bg} ${lc.text} border-transparent ring-2 ring-green-500`;
                  } else if (state === "incorrect") {
                    bubbleClass += ` ${lc.bg} ${lc.text} border-transparent ring-2 ring-red-500`;
                  } else if (state === "missed") {
                    bubbleClass += ` ${lc.bgLight} ${lc.textLight} border-transparent ring-2 ring-green-400 ring-dashed`;
                  } else {
                    // blank — unselected, not correct
                    bubbleClass += " bg-white border-slate-200 text-slate-300";
                  }
                } else {
                  // Entry mode (IN_PROGRESS) or no correctChoices
                  if (isSelected) {
                    bubbleClass += ` ${lc.bg} ${lc.text} border-transparent`;
                  } else {
                    bubbleClass += " bg-white border-slate-300 text-slate-700 hover:bg-slate-100";
                  }
                }

                return (
                  <div key={c} className="flex flex-col items-center">
                    <button
                      type="button"
                      disabled={submitted}
                      onClick={(e) => { e.stopPropagation(); pick(idx, c); if (idx < rows.length - 1) setActive(idx + 1); }}
                      className={bubbleClass}
                    >
                      {c}
                    </button>
                    {state === "incorrect" && (
                      <span className="text-[9px] text-slate-500 mt-0.5">→ {correct}</span>
                    )}
                  </div>
                );
              })}
```

Note: Wrapping the button in a `<div className="flex flex-col items-center">` allows the `→ X` badge to appear below the bubble without affecting layout of adjacent bubbles.

- [ ] **Step 3: Update page.tsx — build and pass correctChoices**

In `src/app/(faculty)/faculty/attempts/[attemptId]/page.tsx`, add the `correctChoices` derivation after the `grid` computation, then pass it to `<AnswerGrid>`:

```tsx
// Add after the grid computation (after line 30):
  const correctChoices = attempt.status === "SUBMITTED"
    ? Object.fromEntries(
        attempt.exam.questions.map((q) => [q.id, q.correctChoice])
      )
    : undefined;
```

Then update the `<AnswerGrid>` JSX:

```tsx
// BEFORE:
      <AnswerGrid
        attemptId={attempt.id}
        submitted={attempt.status === "SUBMITTED"}
        score={attempt.score}
        percent={attempt.percent}
        passed={attempt.passed}
        initial={grid}
      />

// AFTER:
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

- [ ] **Step 4: Verify TypeScript passes**

```bash
npx tsc --noEmit
```

Expected: no errors. Common issues to watch for:
- `c as Choice` cast needed because `CHOICES.map((c) => ...)` infers `c` as `Choice` from the typed array — should be fine without cast, but add it if TypeScript complains about the `LETTER_COLOR` index
- `correct` from `correctChoices?.[r.questionId]` is `string | undefined` — `getReviewState` accepts `string | undefined` for `correct` parameter, so this is fine

- [ ] **Step 5: Commit**

```bash
git add src/app/\(faculty\)/faculty/attempts/\[attemptId\]/AnswerGrid.tsx
git add src/app/\(faculty\)/faculty/attempts/\[attemptId\]/page.tsx
git commit -m "feat: AnswerGrid letter color identity and review state indicators"
```

---

## Task 4: Build Verification

**Files:** None changed

- [ ] **Step 1: Run TypeScript check**

```bash
npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 2: Run production build**

```bash
npx next build
```
Expected: build completes, no compilation errors, 29+ static pages generated.

- [ ] **Step 3: Manual smoke checks (dev server)**

Start the dev server:
```bash
npx next dev
```

Check these behaviors:

**AddStudentModal:**
- Open "Add Student" on any class page — modal should be wider (`max-w-xl`)
- Type `2025` into Student # → shows `2025`
- Continue typing `12345` → shows `2025-12345`
- Type `6` (9th digit) → auto-completes to `2025-12345-LQ-0` — no more digits accepted
- Clear the field and submit → browser required validation fires (empty field)
- Type `202512` (partial) and submit → inline error `"Invalid format — must be YYYY-XXXXX-LQ-0"` appears before API call
- Leave Email blank → form submits without error (email truly optional)
- 2-column layout: Student#|Year on row 1, FirstName|LastName on row 2, Email full-width on row 3, Password full-width on row 4

**QuestionsEditor:**
- Go to any exam's questions editor
- Click the answer button (shows current letter e.g. "A") → cycles to "B"
- Click again → cycles to "C", then D, E, A (wraps)
- No dropdown appears
- Read-only exam: button is disabled, clicking does nothing

**AnswerGrid (Faculty Attempt Review):**
- Open a SUBMITTED attempt as faculty
- Correct answers show sky/violet/amber/emerald/rose colored bubbles with a green ring
- Wrong answers show the chosen letter's color with a red ring and `→ X` badge below
- Missed correct answers show a light color with a dashed green ring
- Open an IN_PROGRESS attempt as faculty — colored bubbles for chosen answers, no rings, no badges

- [ ] **Step 4: Commit build verification (no-op commit if no changes)**

If no fixes were needed, no commit required. If fixes were made during smoke checks, commit them:

```bash
git add -p   # stage only what you fixed
git commit -m "fix: Slice 7A smoke check corrections"
```

---

## Success Criteria

1. `tsc --noEmit` passes with no errors
2. `next build` completes successfully
3. Student number input auto-formats as the user types 9 digits → `YYYY-XXXXX-LQ-0`
4. Submitting with a partial student number shows an inline error before any API call
5. Email field accepts blank without error
6. Answer key cycles A→B→C→D→E→A on single click; no dropdown appears
7. Faculty attempt review (SUBMITTED): correct answers show green rings, wrong answers show red rings with `→ X` badge, missed correct answers show dashed green rings
8. Letter colors (sky/violet/amber/emerald/rose) appear on selected bubbles during entry mode too
9. Student-facing pages show no answer key data (student attempt page unchanged)
