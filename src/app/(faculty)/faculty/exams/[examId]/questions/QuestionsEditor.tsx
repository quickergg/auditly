"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

type Choice = "A" | "B" | "C" | "D" | "E";
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

type Q = {
  number: number;
  prompt: string;
  choiceA: string;
  choiceB: string;
  choiceC: string;
  choiceD: string;
  choiceE: string;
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

function isComplete(q: Q): boolean {
  return (
    q.prompt.trim().length > 0 &&
    CHOICES.every((c) => q[`choice${c}` as `choice${Choice}`].trim().length > 0)
  );
}

export function QuestionsEditor({
  examId,
  readOnly,
  totalItems,
  initial,
}: {
  examId: string;
  readOnly: boolean;
  totalItems: number;
  initial: Q[];
}) {
  const router = useRouter();

  // ── Rows ──────────────────────────────────────────────────────
  const [rows, setRows] = useState<Q[]>(() => {
    const byNum = new Map(initial.map((q) => [q.number, q]));
    return Array.from({ length: totalItems }, (_, i) => byNum.get(i + 1) ?? blankQuestion(i + 1));
  });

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

  // ── Row overflow menu ──────────────────────────────────────────
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (menuFor === null) return;
    function onMouseDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuFor(null);
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [menuFor]);

  // ── Choices modal (edit all A–E for one row) ───────────────────
  const [choicesFor, setChoicesFor] = useState<number | null>(null);
  const editingRow = choicesFor !== null
    ? (rows.find((r) => r.number === choicesFor) ?? null)
    : null;

  useEffect(() => {
    if (choicesFor === null) return;
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setChoicesFor(null); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [choicesFor]);

  // ── Bulk topic popover ─────────────────────────────────────────
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTopic, setBulkTopic] = useState("");
  const [bulkFrom, setBulkFrom] = useState(1);
  const [bulkTo, setBulkTo] = useState(totalItems);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const bulkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bulkOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (bulkRef.current && !bulkRef.current.contains(e.target as Node)) {
        setBulkOpen(false);
        setBulkError(null);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [bulkOpen]);

  function applyBulkTopic() {
    setBulkError(null);
    if (!bulkTopic.trim()) { setBulkError("Topic name is required."); return; }
    const from = Math.round(bulkFrom);
    const to = Math.round(bulkTo);
    if (from < 1 || to > totalItems || from > to) {
      setBulkError(`Range must be 1–${totalItems} with From ≤ To.`);
      return;
    }
    setRows((rs) =>
      rs.map((r) => r.number >= from && r.number <= to ? { ...r, topic: bulkTopic.trim() } : r)
    );
    setDirty(true);
    setBulkOpen(false);
    setBulkTopic("");
    setBulkFrom(1);
    setBulkTo(totalItems);
  }

  // ── Drag reorder ───────────────────────────────────────────────
  const dragIdxRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // ── Pagination ─────────────────────────────────────────────────
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(0);
  const pageCount = Math.ceil(totalItems / PAGE_SIZE);
  const pageRows = useMemo(
    () => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [rows, page]
  );
  const completeCount = rows.filter(isComplete).length;

  // ── Misc state ─────────────────────────────────────────────────
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // ── Helpers ────────────────────────────────────────────────────
  function update(globalIdx: number, patch: Partial<Q>) {
    setDirty(true);
    setRows((rs) => rs.map((r, i) => (i === globalIdx ? { ...r, ...patch } : r)));
  }

  function duplicateRow(num: number) {
    const src = rows.find((r) => r.number === num);
    if (!src) { setMenuFor(null); return; }
    const nextBlank = rows.find((r) => r.number > num && !isComplete(r));
    if (nextBlank) {
      setRows((rs) => rs.map((r) => r.number === nextBlank.number ? { ...src, number: r.number } : r));
      setDirty(true);
    }
    setMenuFor(null);
  }

  function clearRow(num: number) {
    setRows((rs) => rs.map((r) => r.number === num ? blankQuestion(num) : r));
    setDirty(true);
    setMenuFor(null);
  }

  function fillBlanks() {
    setRows((rs) =>
      rs.map((r) => ({
        ...r,
        prompt:  r.prompt  || `Sample question ${r.number}`,
        choiceA: r.choiceA || "Option A",
        choiceB: r.choiceB || "Option B",
        choiceC: r.choiceC || "Option C",
        choiceD: r.choiceD || "Option D",
        choiceE: r.choiceE || "Option E",
      }))
    );
    setDirty(true);
  }

  // ── Drag handlers ──────────────────────────────────────────────
  function onDragStart(pageRowIdx: number) {
    dragIdxRef.current = page * PAGE_SIZE + pageRowIdx;
  }
  function onDragOver(e: React.DragEvent, pageRowIdx: number) {
    e.preventDefault();
    setDragOverIdx(pageRowIdx);
  }
  function onDrop(e: React.DragEvent, pageRowIdx: number) {
    e.preventDefault();
    setDragOverIdx(null);
    const srcGlobal = dragIdxRef.current;
    if (srcGlobal === null) return;
    const tgtGlobal = page * PAGE_SIZE + pageRowIdx;
    dragIdxRef.current = null;
    if (srcGlobal === tgtGlobal) return;
    setDirty(true);
    setRows((rs) => {
      const arr = [...rs];
      const [removed] = arr.splice(srcGlobal, 1);
      arr.splice(tgtGlobal, 0, removed);
      return arr.map((r, i) => ({ ...r, number: i + 1 }));
    });
  }

  // ── Save ───────────────────────────────────────────────────────
  async function save() {
    setError(null);
    const incomplete = rows.find((r) => !isComplete(r));
    if (incomplete) {
      setError(
        `Question ${incomplete.number} is incomplete — prompt and all choices A–E are required. Use ⋯ → Edit choices to fill them in.`
      );
      return;
    }
    setDirty(false);
    setPending(true);
    const res = await fetch(`/api/exams/${examId}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questions: rows.map((r) => ({ ...r, topic: r.topic.trim() || undefined })),
      }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed to save questions.");
      setDirty(true);
      return;
    }
    router.refresh();
  }

  // ── Render ─────────────────────────────────────────────────────
  // Grid: drag(20px) | #(44px) | prompt(1fr) | answer(56px) | topic(120px) | menu(20px)
  const GRID = "20px 44px 1fr 56px 120px 20px";

  return (
    <div className="space-y-3">

      {/* ── Toolbar ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap text-sm">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${completeCount === totalItems ? "bg-green-500" : "bg-amber-400"}`} />
            <span className="text-slate-500">{completeCount}/{totalItems} complete</span>
          </div>
          {dirty && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-medium">
              Unsaved changes
            </span>
          )}
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <span className="text-slate-400 text-xs">Page:</span>
              {Array.from({ length: pageCount }, (_, i) => {
                const start = i * PAGE_SIZE + 1;
                const end = Math.min((i + 1) * PAGE_SIZE, totalItems);
                const allDone = rows.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE).every(isComplete);
                return (
                  <button
                    key={i}
                    onClick={() => setPage(i)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      i === page
                        ? "bg-slate-900 text-white"
                        : allDone
                        ? "bg-green-100 text-green-800 hover:bg-green-200"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {start}–{end}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2 flex-wrap">
            {process.env.NODE_ENV !== "production" && (
              <Button variant="ghost" size="sm" onClick={fillBlanks}>Fill blanks (dev)</Button>
            )}

            {/* Bulk Topic Assign popover */}
            <div className="relative" ref={bulkRef}>
              <button
                type="button"
                onClick={() => { setBulkOpen((v) => !v); setBulkError(null); }}
                className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                    d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                Assign Topic Range
              </button>

              {bulkOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-dropdown border border-slate-100 z-30 p-4 space-y-3">
                  <p className="text-sm font-semibold text-slate-800">Assign Topic Range</p>
                  {bulkError && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{bulkError}</p>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Topic Name</label>
                    <input
                      type="text"
                      value={bulkTopic}
                      onChange={(e) => { setBulkTopic(e.target.value); setBulkError(null); }}
                      placeholder="e.g. Auditing Standards"
                      autoFocus
                      className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">From Item</label>
                      <input
                        type="number" min={1} max={totalItems} value={bulkFrom}
                        onChange={(e) => { setBulkFrom(Number(e.target.value)); setBulkError(null); }}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">To Item</label>
                      <input
                        type="number" min={1} max={totalItems} value={bulkTo}
                        onChange={(e) => { setBulkTo(Number(e.target.value)); setBulkError(null); }}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={applyBulkTopic}
                      className="flex-1 rounded-lg bg-indigo-600 text-white text-sm font-medium py-1.5 hover:bg-indigo-700 transition-colors"
                    >
                      Apply Topic Range
                    </button>
                    <button
                      type="button"
                      onClick={() => { setBulkOpen(false); setBulkError(null); }}
                      className="px-3 py-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <Button onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Save all questions"}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</p>
      )}

      {/* ── Question table ────────────────────────────────────── */}
      <div className="rounded-xl bg-white shadow-card overflow-hidden">

        {/* Column header */}
        <div
          className="hidden md:grid items-center gap-x-2 px-3 py-2 bg-slate-50 border-b border-slate-100 text-[10px] font-semibold text-slate-400 uppercase tracking-wider select-none"
          style={{ gridTemplateColumns: GRID }}
        >
          <div />
          <div>#</div>
          <div>Question</div>
          <div>Answer</div>
          <div>Topic</div>
          <div />
        </div>

        {/* Rows */}
        {pageRows.map((q, pageRowIdx) => {
          const globalIdx = page * PAGE_SIZE + pageRowIdx;
          const complete = isComplete(q);
          const isDragTarget = dragOverIdx === pageRowIdx;
          const isMenuOpen = menuFor === q.number;
          const hasContent = q.prompt.trim().length > 0;

          return (
            <div
              key={q.number}
              className={`group border-b border-slate-50 last:border-0 transition-colors ${
                isDragTarget ? "bg-indigo-50/70 border-indigo-200" : "hover:bg-slate-50/40"
              }`}
              draggable={!readOnly}
              onDragStart={() => onDragStart(pageRowIdx)}
              onDragOver={(e) => onDragOver(e, pageRowIdx)}
              onDrop={(e) => onDrop(e, pageRowIdx)}
              onDragEnd={() => { setDragOverIdx(null); dragIdxRef.current = null; }}
            >
              <div
                className="grid items-center gap-x-2 px-3 py-1.5"
                style={{ gridTemplateColumns: GRID }}
              >
                {/* Drag handle — hover-reveal */}
                {!readOnly ? (
                  <div className="flex items-center justify-center text-transparent group-hover:text-slate-300 cursor-grab active:cursor-grabbing transition-colors">
                    <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                      <circle cx="3" cy="2.5"  r="1.1" />
                      <circle cx="9" cy="2.5"  r="1.1" />
                      <circle cx="3" cy="7"    r="1.1" />
                      <circle cx="9" cy="7"    r="1.1" />
                      <circle cx="3" cy="11.5" r="1.1" />
                      <circle cx="9" cy="11.5" r="1.1" />
                    </svg>
                  </div>
                ) : <div />}

                {/* # + status dot */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${complete ? "bg-green-500" : "bg-amber-400"}`} />
                  <span className="text-xs font-mono text-slate-500 tabular-nums">{q.number}</span>
                </div>

                {/* Question prompt */}
                <input
                  type="text"
                  value={q.prompt}
                  disabled={readOnly}
                  onChange={(e) => update(globalIdx, { prompt: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Question prompt…"
                  className="flex-1 min-w-0 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 placeholder:text-slate-300 text-slate-800 disabled:text-slate-700 cursor-text"
                />

                {/* Answer column — compact dropdown */}
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => setOpenDropdown(openDropdown === globalIdx ? null : globalIdx)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-colors disabled:cursor-default ${
                      hasContent
                        ? "bg-indigo-600 text-white hover:bg-indigo-700"
                        : "bg-slate-100 text-slate-300"
                    }`}
                  >
                    {hasContent ? q.correctChoice : "—"}
                    {!readOnly && hasContent && (
                      <svg className="w-2 h-2 shrink-0" fill="none" viewBox="0 0 8 5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}>
                        <path d="M1 1l3 3 3-3" />
                      </svg>
                    )}
                  </button>
                  {openDropdown === globalIdx && (
                    <div
                      ref={dropdownRef}
                      className="absolute left-0 top-full mt-0.5 z-20 bg-white rounded-lg shadow-dropdown border border-slate-100 py-1 min-w-[40px]"
                    >
                      {CHOICES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => { update(globalIdx, { correctChoice: c }); setOpenDropdown(null); }}
                          className={`flex items-center justify-center w-full h-7 text-[11px] font-bold transition-colors ${
                            q.correctChoice === c
                              ? "bg-indigo-600 text-white"
                              : "text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Topic — quiet at rest, visible on hover/focus */}
                <input
                  type="text"
                  value={q.topic}
                  disabled={readOnly}
                  onChange={(e) => update(globalIdx, { topic: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Topic…"
                  className="text-xs bg-transparent border-none outline-none focus:ring-0 p-0 min-w-0 text-slate-300 group-hover:text-slate-500 focus:text-slate-600 placeholder:text-transparent group-hover:placeholder:text-slate-300 focus:placeholder:text-slate-300 transition-colors cursor-text"
                />

                {/* ⋯ overflow menu — hover-reveal */}
                {!readOnly ? (
                  <div className="relative flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setMenuFor(isMenuOpen ? null : q.number)}
                      className="flex items-center justify-center w-6 h-6 rounded text-slate-300 hover:text-slate-600 hover:bg-slate-100 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="12" cy="5"  r="1.5" />
                        <circle cx="12" cy="12" r="1.5" />
                        <circle cx="12" cy="19" r="1.5" />
                      </svg>
                    </button>
                    {isMenuOpen && (
                      <div
                        ref={menuRef}
                        className="absolute right-0 top-full mt-1 w-36 bg-white rounded-lg shadow-dropdown border border-slate-100 z-20 py-1"
                      >
                        <button
                          type="button"
                          onClick={() => { setChoicesFor(q.number); setMenuFor(null); }}
                          className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 text-left transition-colors"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5" />
                            <path d="M17.586 3.586a2 2 0 112.828 2.828L12 15l-4 1 1-4 8.586-8.414z" />
                          </svg>
                          Edit choices
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateRow(q.number)}
                          className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 text-left transition-colors"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <rect x="9" y="9" width="13" height="13" rx="2" />
                            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                          </svg>
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => clearRow(q.number)}
                          className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 text-left transition-colors"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                          </svg>
                          Clear row
                        </button>
                      </div>
                    )}
                  </div>
                ) : <div />}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Edit Choices modal ──────────────────────────────────── */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
          onClick={(e) => { if (e.target === e.currentTarget) setChoicesFor(null); }}
        >
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-card-hover ring-1 ring-black/5 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Edit Choices</h3>
                <p className="text-xs text-slate-400 mt-0.5">Question {editingRow.number}</p>
              </div>
              <button
                type="button"
                onClick={() => setChoicesFor(null)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-4 space-y-2">
              {CHOICES.map((c, i) => {
                const globalIdx = editingRow.number - 1;
                const isCorrect = editingRow.correctChoice === c;
                return (
                  <div
                    key={c}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors ${
                      isCorrect ? "border-green-200 bg-green-50" : "border-slate-100 hover:border-slate-200"
                    }`}
                  >
                    <span className={`flex items-center justify-center w-5 h-5 rounded text-[11px] font-bold shrink-0 ${
                      isCorrect ? "bg-green-500 text-white" : "bg-slate-100 text-slate-400"
                    }`}>
                      {c}
                    </span>
                    <input
                      type="text"
                      value={editingRow[`choice${c}` as `choice${Choice}`]}
                      // eslint-disable-next-line jsx-a11y/no-autofocus
                      autoFocus={i === 0}
                      disabled={readOnly}
                      onChange={(e) => update(globalIdx, { [`choice${c}`]: e.target.value } as Partial<Q>)}
                      placeholder={`Choice ${c}…`}
                      className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 placeholder:text-slate-300 text-slate-800"
                    />
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setChoicesFor(null)}
                className="rounded-lg bg-indigo-600 text-white text-sm font-medium px-5 py-2 hover:bg-indigo-700 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
