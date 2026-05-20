"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type Choice = "A" | "B" | "C" | "D" | "E";
type Q = {
  number: number;
  prompt: string;
  choiceA: string; choiceB: string; choiceC: string; choiceD: string; choiceE: string;
  correctChoice: Choice;
  topic: string;
};

function blankQuestion(n: number): Q {
  return {
    number: n, prompt: "",
    choiceA: "", choiceB: "", choiceC: "", choiceD: "", choiceE: "",
    correctChoice: "A", topic: "",
  };
}

export function QuestionsEditor({
  examId, readOnly, totalItems, initial,
}: { examId: string; readOnly: boolean; totalItems: number; initial: Q[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Q[]>(() => {
    const byNum = new Map(initial.map((q) => [q.number, q]));
    return Array.from({ length: totalItems }, (_, i) => byNum.get(i + 1) ?? blankQuestion(i + 1));
  });
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const PAGE_SIZE = 25;
  const pageCount = Math.ceil(totalItems / PAGE_SIZE);
  const pageRows = useMemo(
    () => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [rows, page]
  );

  function update(idx: number, patch: Partial<Q>) {
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function fillBlanks() {
    setRows((rs) => rs.map((r) => ({
      ...r,
      prompt: r.prompt || `Sample question ${r.number}`,
      choiceA: r.choiceA || "Option A",
      choiceB: r.choiceB || "Option B",
      choiceC: r.choiceC || "Option C",
      choiceD: r.choiceD || "Option D",
      choiceE: r.choiceE || "Option E",
    })));
  }

  async function save() {
    setError(null);
    for (const r of rows) {
      if (!r.prompt.trim() || !r.choiceA.trim() || !r.choiceB.trim() || !r.choiceC.trim() || !r.choiceD.trim() || !r.choiceE.trim()) {
        setError(`Question ${r.number} is incomplete.`);
        return;
      }
    }
    setPending(true);
    const res = await fetch(`/api/exams/${examId}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questions: rows.map((r) => ({
          ...r,
          topic: r.topic.trim() || undefined,
        })),
      }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <span>Page</span>
          {Array.from({ length: pageCount }, (_, i) => (
            <Button key={i} size="sm" variant={i === page ? "primary" : "secondary"} onClick={() => setPage(i)}>
              {i * PAGE_SIZE + 1}–{Math.min((i + 1) * PAGE_SIZE, totalItems)}
            </Button>
          ))}
        </div>
        {!readOnly && (
          <div className="flex items-center gap-2">
            {process.env.NODE_ENV !== "production" && (
              <Button variant="ghost" size="sm" onClick={fillBlanks}>Fill blanks (dev)</Button>
            )}
            <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save all questions"}</Button>
          </div>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        {pageRows.map((q) => {
          const idx = q.number - 1;
          return (
            <div key={q.number} className="rounded-md border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-3 mb-2">
                <span className="font-medium w-10 shrink-0">#{q.number}</span>
                <Input
                  value={q.prompt}
                  placeholder="Question prompt"
                  disabled={readOnly}
                  onChange={(e) => update(idx, { prompt: e.target.value })}
                  className="flex-1"
                />
                <Input
                  value={q.topic}
                  placeholder="Topic (optional)"
                  disabled={readOnly}
                  onChange={(e) => update(idx, { topic: e.target.value })}
                  className="w-36 shrink-0 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {(["A", "B", "C", "D", "E"] as const).map((c) => (
                  <label key={c} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name={`q-${q.number}-correct`}
                      checked={q.correctChoice === c}
                      disabled={readOnly}
                      onChange={() => update(idx, { correctChoice: c })}
                    />
                    <span className="w-4">{c}</span>
                    <Input
                      value={q[`choice${c}` as `choice${Choice}`]}
                      placeholder={`Choice ${c}`}
                      disabled={readOnly}
                      onChange={(e) => update(idx, { [`choice${c}`]: e.target.value } as Partial<Q>)}
                    />
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
