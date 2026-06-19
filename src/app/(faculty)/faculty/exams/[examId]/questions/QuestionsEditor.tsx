"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { ImportQuestionsModal } from "./ImportQuestionsModal";

type Choice = "A" | "B" | "C" | "D" | "E";
const CHOICES: Choice[] = ["A", "B", "C", "D", "E"];

const CHOICE_BADGE: Record<Choice, string> = {
  A: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  B: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  C: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  D: "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300",
  E: "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300",
};

const DIFFICULTY_CHIP: Record<string, string> = {
  Easy: "bg-emerald-100 text-emerald-700",
  Medium: "bg-amber-100 text-amber-700",
  Hard: "bg-red-100 text-red-700",
};

const COGNITIVE_CHIP: Record<string, string> = {
  Remember: "bg-slate-100 text-slate-600",
  Understand: "bg-blue-100 text-blue-700",
  Apply: "bg-indigo-100 text-indigo-700",
  Analyze: "bg-purple-100 text-purple-700",
  Evaluate: "bg-orange-100 text-orange-700",
  Create: "bg-red-100 text-red-700",
};

type Q = {
  id?: string;
  number: number;
  prompt: string;
  choiceA: string;
  choiceB: string;
  choiceC: string;
  choiceD: string;
  choiceE: string;
  correctChoice: Choice | null;
  topic: string;
  choicesMeta?: string;
  aiDifficulty?: string;
  aiCognitiveLevel?: string;
};

function blankQuestion(n: number): Q {
  return {
    number: n, prompt: "",
    choiceA: "", choiceB: "", choiceC: "", choiceD: "", choiceE: "",
    correctChoice: null,
    topic: "",
  };
}

function isComplete(q: Q): boolean {
  if (!q.prompt.trim()) return false;
  const nonEmpty = CHOICES.filter((c) => q[`choice${c}` as `choice${Choice}`].trim().length > 0);
  if (nonEmpty.length < 2) return false;
  return q.correctChoice !== null && nonEmpty.includes(q.correctChoice);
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
  const [showImport, setShowImport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [editorTagState, setEditorTagState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [editorTagWarnings, setEditorTagWarnings] = useState<string[]>([]);
  const [retagMode, setRetagMode] = useState(false);

  // ── Helpers ────────────────────────────────────────────────────
  function update(globalIdx: number, patch: Partial<Q>) {
    setDirty(true);
    setRows((rs) => rs.map((r, i) => (i === globalIdx ? { ...r, ...patch } : r)));
  }

  function cycleAnswer(globalIdx: number, current: Choice | null) {
    const idx = current === null ? -1 : CHOICES.indexOf(current);
    const next = idx === CHOICES.length - 1 ? null : CHOICES[idx + 1];
    update(globalIdx, { correctChoice: next });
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
        `Question ${incomplete.number} is incomplete — a prompt, at least 2 choices, and a valid correct answer are required.`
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

  // ── Tag ────────────────────────────────────────────────────────
  async function handleEditorTag() {
    setEditorTagState("loading");
    setEditorTagWarnings([]);

    // Only send questions that have a DB id
    const toTag = retagMode
      ? rows.filter((r) => r.id)
      : rows.filter((r) => r.id && (!r.topic || !r.aiDifficulty || !r.aiCognitiveLevel));

    if (toTag.length === 0) {
      setEditorTagState("done");
      setRetagMode(true);
      return;
    }

    const questionsPayload = toTag.map((r) => ({
      id: r.id!,
      prompt: r.prompt,
      choices: Object.fromEntries(
        (["A", "B", "C", "D", "E"] as const)
          .filter((c) => r[`choice${c}` as `choice${Choice}`].trim())
          .map((c) => [c, r[`choice${c}` as `choice${Choice}`]])
      ),
    }));

    try {
      const capturedAt = new Date().toISOString();
      const tagRes = await fetch(`/api/exams/${examId}/tag-questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions: questionsPayload }),
      });
      if (!tagRes.ok) {
        const d = await tagRes.json().catch(() => ({}));
        setEditorTagState("error");
        setEditorTagWarnings([d.error ?? "AI tagging request failed."]);
        return;
      }
      const tagData: {
        tags: { id: string; topic: string | null; aiDifficulty: string | null; aiCognitiveLevel: string | null }[];
        warnings: { chunk: number; reason: string }[];
      } = await tagRes.json();

      const applyRes = await fetch(`/api/exams/${examId}/apply-tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tags: tagData.tags.map((t) => ({ ...t, capturedAt })),
          retagMode,
        }),
      });
      if (!applyRes.ok) {
        const d = await applyRes.json().catch(() => ({}));
        setEditorTagState("error");
        setEditorTagWarnings([d.error ?? "Failed to save AI tags."]);
        return;
      }
      const applyData: { updated: number; warnings: string[] } = await applyRes.json();

      // Update local rows state so UI reflects new tags without waiting for router.refresh()
      const tagMap = new Map(tagData.tags.map((t) => [t.id, t]));
      setRows((rs) =>
        rs.map((r) => {
          if (!r.id) return r;
          const tag = tagMap.get(r.id);
          if (!tag) return r;
          return {
            ...r,
            // r.topic is "" (not null) for blank topics due to ?? "" in page.tsx; semantically equivalent to server's === null check
            topic: (retagMode || !r.topic) && tag.topic ? tag.topic : r.topic,
            aiDifficulty: tag.aiDifficulty ?? r.aiDifficulty,
            aiCognitiveLevel: tag.aiCognitiveLevel ?? r.aiCognitiveLevel,
          };
        })
      );

      const allWarnings = [
        ...tagData.warnings.map((w) => w.reason),
        ...applyData.warnings,
      ];
      setEditorTagWarnings(allWarnings);
      setEditorTagState("done");
      setRetagMode(true);
      router.refresh();
    } catch {
      setEditorTagState("error");
      setEditorTagWarnings(["Network error. Please check your connection and try again."]);
    }
  }

  // ── Render ─────────────────────────────────────────────────────
  // Grid: drag(20px) | #(44px) | prompt(1fr) | answer(56px) | topic(120px) | menu(20px)
  const GRID = "20px 44px 1fr 56px 120px 20px";

  return (
    <div className="space-y-3">

      {readOnly && (
        <div className="flex items-start gap-3 rounded-lg bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-4 py-3">
          <svg className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          <p className="text-sm text-slate-600 dark:text-zinc-300">
            <strong>Read-only.</strong> Questions are locked once an exam is activated. To prevent errors, answers can only be encoded — not edited — at this stage.
          </p>
        </div>
      )}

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
                title="Set the same topic for a range of questions at once"
                className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                    d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                Bulk Assign Topic
              </button>

              {bulkOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-zinc-800 rounded-xl shadow-dropdown border border-slate-100 dark:border-zinc-700 z-30 p-4 space-y-3">
                  <p className="text-sm font-semibold text-slate-800 dark:text-zinc-100">Bulk Assign Topic</p>
                  {bulkError && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{bulkError}</p>
                  )}
                  <FormField label="Topic Name" htmlFor="bulk-topic">
                    <input
                      id="bulk-topic"
                      type="text"
                      value={bulkTopic}
                      onChange={(e) => { setBulkTopic(e.target.value); setBulkError(null); }}
                      placeholder="e.g. Auditing Standards"
                      autoFocus
                      className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent transition-colors"
                    />
                  </FormField>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label="From Item" htmlFor="bulk-from">
                      <input
                        id="bulk-from"
                        type="number" min={1} max={totalItems} value={bulkFrom}
                        onChange={(e) => { setBulkFrom(Number(e.target.value)); setBulkError(null); }}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent transition-colors"
                      />
                    </FormField>
                    <FormField label="To Item" htmlFor="bulk-to">
                      <input
                        id="bulk-to"
                        type="number" min={1} max={totalItems} value={bulkTo}
                        onChange={(e) => { setBulkTo(Number(e.target.value)); setBulkError(null); }}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent transition-colors"
                      />
                    </FormField>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Button onClick={applyBulkTopic} className="flex-1">
                      Apply Topic Range
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => { setBulkOpen(false); setBulkError(null); }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleEditorTag}
              disabled={editorTagState === "loading" || pending}
              title="Use AI to automatically classify each question by difficulty (Easy/Medium/Hard) and Bloom's cognitive level. Topics you've manually entered are preserved."
              className="inline-flex items-center gap-1.5 text-sm font-medium border border-teal-200 bg-teal-50 text-teal-700 px-3 py-1.5 rounded-lg hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors"
            >
              {editorTagState === "loading" ? (
                <>
                  <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                  Tagging…
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
                  </svg>
                  {retagMode ? "Regenerate AI Tags" : "Generate AI Tags"}
                </>
              )}
            </button>

            <Button variant="ghost" onClick={() => setShowImport(true)}>
              Import from File
            </Button>

            <Button onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Save all questions"}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</p>
      )}

      {editorTagWarnings.length > 0 && (
        <div className={`text-sm rounded-lg px-4 py-3 border ${editorTagState === "error" ? "bg-red-50 border-red-200 text-red-700" : "bg-amber-50 border-amber-200 text-amber-700"}`}>
          <p className="font-medium mb-1">
            {editorTagState === "error" ? "AI tagging failed." : `AI tagging — ${editorTagWarnings.length} issue(s).`}
          </p>
          <ul className="text-xs space-y-0.5">
            {editorTagWarnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}

      {/* ── Question table ────────────────────────────────────── */}
      {pageRows.length === 0 ? (
        <EmptyState
          icon={
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
          title="No questions yet"
          message="Add your first question below."
        />
      ) : (
        <Table density="comfortable">
          {/* Column header */}
          <THead>
            <tr
              className="hidden md:grid items-center gap-x-2 px-3 py-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider select-none"
              style={{ gridTemplateColumns: GRID }}
            >
              <TH className="p-0" />
              <TH className="p-0">#</TH>
              <TH className="p-0">Question</TH>
              <TH className="p-0">Answer</TH>
              <TH className="p-0">Topic</TH>
              <TH className="p-0" />
            </tr>
          </THead>

          <TBody>
            {pageRows.map((q, pageRowIdx) => {
              const globalIdx = page * PAGE_SIZE + pageRowIdx;
              const complete = isComplete(q);
              const isDragTarget = dragOverIdx === pageRowIdx;
              const isMenuOpen = menuFor === q.number;
              const hasContent = q.prompt.trim().length > 0;

              return (
                <TR
                  key={q.number}
                  className={`group border-b border-slate-50 last:border-0 transition-colors ${
                    isDragTarget ? "bg-brand-50/70 border-brand-200" : ""
                  }`}
                  draggable={!readOnly}
                  onDragStart={() => onDragStart(pageRowIdx)}
                  onDragOver={(e) => onDragOver(e, pageRowIdx)}
                  onDrop={(e) => onDrop(e, pageRowIdx)}
                  onDragEnd={() => { setDragOverIdx(null); dragIdxRef.current = null; }}
                  style={{ display: "grid", gridTemplateColumns: GRID, alignItems: "center", gap: "0 0.5rem", padding: "0.375rem 0.75rem" } as React.CSSProperties}
                >
                  {/* Drag handle — hover-reveal */}
                  {!readOnly ? (
                    <td className="flex items-center justify-center text-transparent group-hover:text-slate-300 cursor-grab active:cursor-grabbing transition-colors p-0">
                      <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                        <circle cx="3" cy="2.5"  r="1.1" />
                        <circle cx="9" cy="2.5"  r="1.1" />
                        <circle cx="3" cy="7"    r="1.1" />
                        <circle cx="9" cy="7"    r="1.1" />
                        <circle cx="3" cy="11.5" r="1.1" />
                        <circle cx="9" cy="11.5" r="1.1" />
                      </svg>
                    </td>
                  ) : <td className="p-0" />}

                  {/* # + status dot */}
                  <td className="flex items-center gap-1.5 min-w-0 p-0">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${complete ? "bg-green-500" : "bg-amber-400"}`} />
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{q.number}</span>
                  </td>

                  {/* Question prompt */}
                  <td className="p-0 min-w-0">
                    <input
                      type="text"
                      value={q.prompt}
                      title={q.prompt || undefined}
                      disabled={readOnly}
                      onChange={(e) => update(globalIdx, { prompt: e.target.value })}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="Question prompt…"
                      className="flex-1 min-w-0 w-full text-sm bg-transparent border-none outline-none focus:ring-0 p-0 placeholder:text-slate-300 text-slate-800 disabled:text-slate-700 cursor-text"
                    />
                    {/* AI tag chips — read-only, informational only */}
                    {(q.aiDifficulty || q.aiCognitiveLevel) && (
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        {q.aiDifficulty && (
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${DIFFICULTY_CHIP[q.aiDifficulty] ?? "bg-slate-100 text-slate-600"}`}>
                            {q.aiDifficulty}
                          </span>
                        )}
                        {q.aiCognitiveLevel && (
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${COGNITIVE_CHIP[q.aiCognitiveLevel] ?? "bg-slate-100 text-slate-600"}`}>
                            {q.aiCognitiveLevel}
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  {/* Answer column — click-to-cycle */}
                  <td className="p-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={readOnly || !hasContent}
                      onClick={() => cycleAnswer(globalIdx, q.correctChoice)}
                      title={readOnly || !hasContent ? undefined : "Click to cycle A → B → C → D → E → [-]"}
                      className={`inline-flex items-center justify-center w-8 h-6 rounded text-[11px] font-bold transition-all disabled:cursor-default ${
                        !hasContent
                          ? "text-slate-300 dark:text-zinc-700"
                          : q.correctChoice !== null
                          ? `${CHOICE_BADGE[q.correctChoice]} cursor-pointer hover:opacity-75`
                          : "text-slate-400 dark:text-zinc-500 cursor-pointer"
                      }`}
                    >
                      {!hasContent ? "—" : q.correctChoice ?? "[-]"}
                    </button>
                  </td>

                  {/* Topic — quiet at rest, visible on hover/focus */}
                  <td className="p-0 min-w-0">
                    <input
                      type="text"
                      value={q.topic}
                      disabled={readOnly}
                      onChange={(e) => update(globalIdx, { topic: e.target.value })}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="Topic…"
                      className="text-xs bg-transparent border-none outline-none focus:ring-0 p-0 min-w-0 w-full text-slate-300 group-hover:text-slate-500 focus:text-slate-600 placeholder:text-transparent group-hover:placeholder:text-slate-300 focus:placeholder:text-slate-300 transition-colors cursor-text"
                    />
                  </td>

                  {/* ⋯ overflow menu — hover-reveal */}
                  {!readOnly ? (
                    <td className="relative flex items-center justify-center p-0" onClick={(e) => e.stopPropagation()}>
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
                          className="absolute right-0 top-full mt-1 w-36 bg-white dark:bg-zinc-800 rounded-lg shadow-dropdown border border-slate-100 dark:border-zinc-700 z-20 py-1"
                        >
                          <button
                            type="button"
                            onClick={() => { setChoicesFor(q.number); setMenuFor(null); }}
                            className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700 text-left transition-colors"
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
                            className="flex items-center gap-2 w-full px-3 py-1.5 text-sm text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700 text-left transition-colors"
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
                    </td>
                  ) : <td className="p-0" />}
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}

      {/* ── Edit Choices modal ──────────────────────────────────── */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
          onClick={(e) => { if (e.target === e.currentTarget) setChoicesFor(null); }}
        >
          <div className="w-full max-w-sm bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Edit Choices</h3>
                <p className="text-xs text-slate-400 mt-0.5">Question {editingRow.number}</p>
              </div>
              <button
                type="button"
                onClick={() => setChoicesFor(null)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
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
                  <FormField key={c} label={`Choice ${c}`} htmlFor={`choice-${c}`}>
                    <div
                      className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors ${
                        isCorrect ? "border-green-200 bg-green-50" : "border-slate-100 hover:border-slate-200"
                      }`}
                    >
                      <span className={`flex items-center justify-center w-5 h-5 rounded text-[11px] font-bold shrink-0 ${
                        isCorrect ? "bg-green-500 text-white" : CHOICE_BADGE[c]
                      }`}>
                        {c}
                      </span>
                      <input
                        id={`choice-${c}`}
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
                  </FormField>
                );
              })}
            </div>
            <div className="px-5 py-4 border-t border-slate-100 flex justify-end">
              <Button onClick={() => setChoicesFor(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Import Questions modal ─────────────────────────────── */}
      {showImport && (
        <ImportQuestionsModal
          examId={examId}
          existingRows={rows as { number: number; prompt: string; choiceA: string; choiceB: string; choiceC: string; choiceD: string; choiceE: string; correctChoice: string; topic: string; choicesMeta?: string; aiDifficulty?: string; aiCognitiveLevel?: string }[]}
          totalItems={totalItems}
          onClose={() => setShowImport(false)}
          onComplete={() => { setShowImport(false); router.refresh(); }}
        />
      )}
    </div>
  );
}
