"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

type Choice = "A" | "B" | "C" | "D" | "E";
type Cell = { questionId: string; number: number; chosen: Choice | null };
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

interface Props {
  examId: string;
  studentId: string;
  questions: { id: string; number: number }[];
  existingAttemptId?: string;
  existingAnswers?: { questionId: string; chosen: string | null }[];
  existingStatus?: "IN_PROGRESS" | "SUBMITTED";
  existingScore?: number | null;
  existingPercent?: number | null;
  existingPassed?: boolean | null;
  passingPercent: number;
  totalItems: number;
  onSubmitted: (attemptId: string, score: number, percent: number, passed: boolean) => void;
  prefillAnswers?: Record<string, string | null>;
}

export function InlineAnswerPanel({
  examId,
  studentId,
  questions,
  existingAttemptId,
  existingAnswers = [],
  existingStatus,
  existingScore,
  existingPercent,
  existingPassed,
  passingPercent,
  totalItems,
  onSubmitted,
  prefillAnswers,
}: Props) {
  const [attemptId, setAttemptId] = useState<string | null>(existingAttemptId ?? null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [rows, setRows] = useState<Cell[]>(() => {
    const answerMap = new Map(existingAnswers.map((a) => [a.questionId, a.chosen as Choice | null]));
    return questions.map((q) => ({
      questionId: q.id,
      number: q.number,
      chosen: answerMap.get(q.id) ?? null,
    }));
  });

  const [active, setActive] = useState<number | null>(null);
  const [pending, setPending] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // Tracks unsaved corrections on an already-submitted attempt
  const [hasCorrections, setHasCorrections] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Prefill from scan
  const [pendingPrefill, setPendingPrefill] = useState<Record<string, string | null> | null>(null);
  const [scanIndicators, setScanIndicators] = useState<Set<string>>(new Set());

  const submitted = existingStatus === "SUBMITTED";
  const blankCount = rows.filter((r) => r.chosen === null).length;

  function applyPrefill(fill: Record<string, string | null>) {
    // fill keys are question numbers (as strings); map to rows by number
    setRows((prev) =>
      prev.map((r) => {
        const key = String(r.number);
        if (key in fill) return { ...r, chosen: (fill[key] as Choice | null) };
        return r;
      })
    );
    setScanIndicators(new Set(Object.keys(fill).filter((k) => fill[k] !== null)));
    setPendingPrefill(null);
    if (submitted) setHasCorrections(true);
  }

  // React to incoming prefillAnswers prop
  useEffect(() => {
    if (!prefillAnswers || Object.keys(prefillAnswers).length === 0) return;

    const hasExistingAnswers = rows.some((r) => r.chosen !== null);

    if (hasExistingAnswers) {
      setPendingPrefill(prefillAnswers);
    } else {
      applyPrefill(prefillAnswers);
    }
  }, [prefillAnswers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Create attempt on mount if none exists
  useEffect(() => {
    if (existingAttemptId || submitted) return;
    setCreating(true);
    fetch(`/api/exams/${examId}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.attempt?.id) {
          setAttemptId(d.attempt.id);
        } else {
          setCreateError(d.error ?? "Failed to start attempt");
        }
        setCreating(false);
      })
      .catch(() => {
        setCreateError("Network error — could not start attempt");
        setCreating(false);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-focus and activate first cell
  useEffect(() => {
    if (!creating) {
      containerRef.current?.focus();
      setActive(0);
    }
  }, [creating]);

  function pick(idx: number, c: Choice | null) {
    setRows((rs) => {
      const updated = rs.map((r, i) => (i === idx ? { ...r, chosen: c } : r));
      const questionNumber = String(rs[idx]?.number);
      setScanIndicators((prev) => {
        if (!prev.has(questionNumber)) return prev;
        const next = new Set(prev);
        next.delete(questionNumber);
        return next;
      });
      return updated;
    });
    if (submitted) setHasCorrections(true);
  }

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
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
      } else if (key === "ARROWUP" || key === "ARROWLEFT") {
        e.preventDefault();
        setActive(Math.max(0, active - 1));
      }
    },
    [active, rows.length] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener("keydown", handleKeyDown);
    return () => el.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  async function saveDraft() {
    if (!attemptId) return;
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

  async function submitAnswers() {
    if (!attemptId) return;
    const confirmMsg =
      blankCount > 0
        ? `${blankCount} question${blankCount > 1 ? "s" : ""} left blank. Submit anyway? Scoring is final.`
        : "Submit this attempt? Scoring is final.";
    if (!confirm(confirmMsg)) return;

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
    const { score, percent, passed } = await sub.json();
    onSubmitted(attemptId, score, percent, passed);
  }

  // Overwrite answers on an already-submitted attempt and recalculate the score
  async function rescoreAttempt() {
    if (!attemptId) return;
    if (!confirm("Override answers and re-score this attempt? The current score will be replaced.")) return;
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
      setError(d.error ?? "Re-score failed");
      return;
    }
    const { score, percent, passed } = await sub.json();
    setHasCorrections(false);
    onSubmitted(attemptId, score, percent, passed);
  }

  function discardCorrections() {
    const answerMap = new Map(existingAnswers.map((a) => [a.questionId, a.chosen as Choice | null]));
    setRows(questions.map((q) => ({
      questionId: q.id,
      number: q.number,
      chosen: answerMap.get(q.id) ?? null,
    })));
    setHasCorrections(false);
    setError(null);
  }

  if (creating) {
    return (
      <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 text-sm text-slate-500">
        Setting up attempt…
      </div>
    );
  }

  if (createError) {
    return (
      <div className="px-6 py-4 border-t border-slate-200 bg-red-50 text-sm text-red-700">
        {createError}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      className="border-t border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/50 outline-none"
    >
      <div className="px-4 py-3 space-y-3">
        {/* Submitted score summary */}
        {submitted && (
          <div className="flex items-center gap-3 text-sm flex-wrap">
            <span className="font-semibold">
              {existingScore}/{totalItems} &nbsp;({existingPercent?.toFixed(1)}%)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                existingPassed
                  ? "bg-green-100 text-green-800"
                  : "bg-red-100 text-red-700"
              }`}
            >
              {existingPassed ? "PASSED" : "FAILED"}
            </span>
            <span className="text-xs text-slate-400">passing: {passingPercent}%</span>
            {hasCorrections && (
              <span className="text-xs text-amber-700 font-medium">· Unsaved corrections</span>
            )}
          </div>
        )}

        {/* Blank count warning (encoding mode or correcting) */}
        {(!submitted || hasCorrections) && blankCount > 0 && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
            {blankCount} unanswered · click any cell then press <kbd className="font-mono bg-white border rounded px-1">A</kbd>–<kbd className="font-mono bg-white border rounded px-1">E</kbd> to encode fast · arrows navigate
          </p>
        )}

        {/* Scan prefill confirmation bar */}
        {pendingPrefill && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 mb-3 flex items-center justify-between gap-3">
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Replace current entries with scan results?
            </p>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={() => applyPrefill(pendingPrefill)}
                className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200 transition-colors"
              >
                Replace
              </button>
              <button
                onClick={() => setPendingPrefill(null)}
                className="text-xs text-slate-400 dark:text-zinc-500 hover:text-slate-600 dark:hover:text-zinc-300 transition-colors"
              >
                Keep current
              </button>
            </div>
          </div>
        )}

        {/* Answer sheet — ledger-style 3-column grid */}
        {(() => {
          const colSize = Math.ceil(rows.length / 3);
          const columns = [
            { start: 0,           end: colSize },
            { start: colSize,     end: colSize * 2 },
            { start: colSize * 2, end: rows.length },
          ].filter((c) => c.start < rows.length);

          return (
            <div className="grid grid-cols-1 sm:grid-cols-3 sm:divide-x divide-slate-100 dark:divide-zinc-700/60">
              {columns.map(({ start, end }) => {
                const first = rows[start]?.number ?? start + 1;
                const last  = rows[end - 1]?.number ?? end;
                return (
                  <div key={start} className="sm:px-3 first:sm:pl-0 last:sm:pr-0">
                    {/* Column range label */}
                    <p className="text-[9px] font-semibold text-slate-300 dark:text-zinc-600 text-center mb-1 uppercase tracking-widest select-none">
                      {first}–{last}
                    </p>

                    {/* Question rows */}
                    {rows.slice(start, end).map((r, colIdx) => {
                      const idx = start + colIdx;
                      const isActive = active === idx;
                      const isBlank  = r.chosen === null;

                      return (
                        <div
                          key={r.questionId}
                          onClick={() => setActive(idx)}
                          className={`group relative flex items-center border-l-2 py-[3px] px-1 cursor-pointer select-none transition-colors ${
                            isActive
                              ? "border-l-blue-500 dark:border-l-blue-400 bg-blue-50/50 dark:bg-blue-900/20"
                              : "border-l-transparent hover:bg-slate-50 dark:hover:bg-zinc-700/30"
                          }`}
                        >
                          {/* Q# + A–E centered as a unit within the row */}
                          <div className="flex items-center gap-2 mx-auto">
                            <span className="w-6 font-mono text-[10px] tabular-nums text-slate-400 dark:text-zinc-500 text-right shrink-0">
                              {r.number}
                            </span>
                            <div className="flex items-center gap-0.5">
                              {CHOICES.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    pick(idx, r.chosen === c ? null : c);
                                    if (idx < rows.length - 1) setActive(idx + 1);
                                  }}
                                  className={`w-6 h-6 rounded-full text-xs font-bold transition-colors shrink-0 ${
                                    r.chosen === c
                                      ? `bg-slate-800 dark:bg-zinc-100 text-white dark:text-zinc-900${scanIndicators.has(String(r.number)) ? " ring-1 ring-amber-400/60 dark:ring-amber-500/60" : ""}`
                                      : "text-slate-300 dark:text-zinc-600 hover:bg-slate-100 dark:hover:bg-zinc-700 hover:text-slate-700 dark:hover:text-zinc-200"
                                  }`}
                                  aria-label={`Q${r.number} ${c}`}
                                  aria-pressed={r.chosen === c}
                                >
                                  {c}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Answer echo — absolute so it doesn't pull centered block off-axis */}
                          <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 ease-out">
                            {!isBlank ? (
                              <span className="text-[9px] font-mono font-semibold text-slate-400 dark:text-zinc-400">
                                {r.chosen}
                              </span>
                            ) : (!submitted || hasCorrections) ? (
                              <span className="text-[9px] text-amber-400 dark:text-amber-600">–</span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* Action bar — encoding */}
        {!submitted && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <Button
              size="sm"
              variant="secondary"
              onClick={saveDraft}
              disabled={!attemptId || pending !== null}
            >
              {pending === "save" ? "Saving…" : "Save draft"}
            </Button>
            <Button
              size="sm"
              onClick={submitAnswers}
              disabled={!attemptId || pending !== null}
            >
              {pending === "submit" ? "Submitting…" : "Submit & score"}
            </Button>
            {savedAt && (
              <span className="text-xs text-slate-400">Saved {savedAt}</span>
            )}
            {error && <span className="text-xs text-red-600">{error}</span>}
          </div>
        )}

        {/* Action bar — correction (submitted + edited) */}
        {submitted && hasCorrections && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <Button
              size="sm"
              onClick={rescoreAttempt}
              disabled={pending !== null}
            >
              {pending === "submit" ? "Re-scoring…" : "Re-score"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={discardCorrections}
              disabled={pending !== null}
            >
              Discard changes
            </Button>
            {error && <span className="text-xs text-red-600">{error}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
