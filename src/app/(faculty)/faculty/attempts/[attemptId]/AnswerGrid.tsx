"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { SubmitConfirmModal } from "@/components/SubmitConfirmModal";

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
  const router = useRouter();
  const [rows, setRows] = useState<Cell[]>(initial);
  const [active, setActive] = useState<number | null>(null);
  const [pending, setPending] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const blankCount = rows.filter((r) => r.chosen === null).length;

  function pick(idx: number, c: Cell["chosen"]) {
    if (submitted) return;
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, chosen: c } : r)));
  }

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (submitted) return;
      if (active === null) return;
      const key = e.key.toUpperCase();
      if (CHOICES.includes(key as Choice)) {
        e.preventDefault();
        pick(active, key as Choice);
        if (active < rows.length - 1) setActive(active + 1);
        return;
      }
      if (key === "BACKSPACE" || key === "DELETE") {
        e.preventDefault();
        pick(active, null);
        return;
      }
      if (key === "ARROWDOWN" || key === "ARROWRIGHT") {
        e.preventDefault();
        setActive(Math.min(rows.length - 1, active + 1));
        return;
      }
      if (key === "ARROWUP" || key === "ARROWLEFT") {
        e.preventDefault();
        setActive(Math.max(0, active - 1));
        return;
      }
    },
    [active, rows.length, submitted]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener("keydown", handleKeyDown);
    return () => el.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  async function saveDraft() {
    setPending("save");
    setError(null);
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

  async function doSubmit() {
    setConfirmOpen(false);
    setPending("submit");
    setError(null);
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
    <>
      <SubmitConfirmModal
        open={confirmOpen}
        blankCount={blankCount}
        totalItems={initial.length}
        onConfirm={doSubmit}
        onCancel={() => setConfirmOpen(false)}
      />

      <div
        ref={containerRef}
        tabIndex={-1}
        className="space-y-4 outline-none"
        onFocus={() => { if (active === null && !submitted) setActive(0); }}
      >
        {submitted && (
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">Result</div>
            <div className="text-2xl font-semibold">
              {score}{" "}
              <span className="text-slate-400 text-lg">/ {initial.length}</span>
              <span className="ml-3 text-base font-normal">{percent?.toFixed(1)}%</span>
              <span className={`ml-3 text-base font-medium ${passed ? "text-green-700" : "text-red-700"}`}>
                {passed ? "PASSED" : "FAILED"}
              </span>
            </div>
          </div>
        )}

        {!submitted && blankCount > 0 && (
          <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
            {blankCount} blank answer{blankCount > 1 ? "s" : ""} · Tip: click a row then press A–E to type answers fast.
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {rows.map((r, idx) => (
            <div
              key={r.questionId}
              onClick={() => !submitted && setActive(idx)}
              className={`flex items-center gap-2 rounded border px-3 py-2 text-sm cursor-pointer transition-colors ${
                active === idx && !submitted
                  ? "border-brand-400 bg-brand-50"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <span className="w-8 font-medium shrink-0">#{r.number}</span>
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
                    bubbleClass += " bg-emerald-100 text-emerald-700 border-transparent ring-1 ring-emerald-200";
                  } else if (state === "incorrect") {
                    bubbleClass += " bg-red-100 text-red-700 border-transparent ring-1 ring-red-200";
                  } else if (state === "missed") {
                    bubbleClass += ` ${lc.bgLight} ${lc.textLight} border-2 border-dashed border-emerald-400`;
                  } else {
                    // blank — unselected, not correct
                    bubbleClass += " bg-slate-100 text-slate-400 border-transparent";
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
                    <span className={`text-[9px] text-slate-500 mt-0.5 ${state === "incorrect" ? "visible" : "invisible"}`}>
                      → {correct ?? ""}
                    </span>
                  </div>
                );
              })}
              <button
                type="button"
                disabled={submitted}
                onClick={(e) => { e.stopPropagation(); pick(idx, null); }}
                className="ml-1 text-xs text-slate-400 hover:text-slate-600 disabled:opacity-40"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        {!submitted && (
          <div className="flex items-center gap-3 flex-wrap">
            <Button variant="secondary" onClick={saveDraft} disabled={pending !== null}>
              {pending === "save" ? "Saving…" : "Save draft"}
            </Button>
            <Button onClick={() => setConfirmOpen(true)} disabled={pending !== null}>
              {pending === "submit" ? "Submitting…" : "Submit & score"}
            </Button>
            {savedAt && <span className="text-xs text-slate-500">Saved at {savedAt}</span>}
            {error && <span className="text-sm text-red-600">{error}</span>}
          </div>
        )}
      </div>
    </>
  );
}
