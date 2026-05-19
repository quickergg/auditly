"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

type Choice = "A" | "B" | "C" | "D" | "E";
type Cell = { questionId: string; number: number; chosen: Choice | null };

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
  const router = useRouter();
  const [rows, setRows] = useState<Cell[]>(initial);
  const [pending, setPending] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  function pick(qid: string, c: Cell["chosen"]) {
    if (submitted) return;
    setRows((rs) => rs.map((r) => (r.questionId === qid ? { ...r, chosen: c } : r)));
  }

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

  async function submit() {
    if (!confirm("Submit this attempt? Scoring is final.")) return;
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
    <div className="space-y-4">
      {submitted && (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">Result</div>
          <div className="text-2xl font-semibold">
            {score} <span className="text-slate-400 text-lg">/ 75</span>
            <span className="ml-3 text-base font-normal">{percent?.toFixed(1)}%</span>
            <span className={`ml-3 text-base font-medium ${passed ? "text-green-700" : "text-red-700"}`}>
              {passed ? "PASSED" : "FAILED"}
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {rows.map((r) => (
          <div key={r.questionId} className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
            <span className="w-8 font-medium">#{r.number}</span>
            {(["A", "B", "C", "D", "E"] as const).map((c) => (
              <button
                key={c}
                type="button"
                disabled={submitted}
                onClick={() => pick(r.questionId, c)}
                className={`w-8 h-8 rounded-full border text-xs font-medium
                  ${r.chosen === c ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 text-slate-700 hover:bg-slate-100"}
                  disabled:opacity-60 disabled:cursor-not-allowed`}
              >{c}</button>
            ))}
            <button
              type="button"
              disabled={submitted}
              onClick={() => pick(r.questionId, null)}
              className="ml-1 text-xs text-slate-500 underline disabled:no-underline disabled:opacity-50"
            >clear</button>
          </div>
        ))}
      </div>

      {!submitted && (
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={saveDraft} disabled={pending !== null}>
            {pending === "save" ? "Saving…" : "Save draft"}
          </Button>
          <Button onClick={submit} disabled={pending !== null}>
            {pending === "submit" ? "Submitting…" : "Submit & score"}
          </Button>
          {savedAt && <span className="text-xs text-slate-500">Saved at {savedAt}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      )}
    </div>
  );
}
