"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

// ── Types ─────────────────────────────────────────────────────────────────────

type ParsedQuestion = {
  prompt: string;
  choices: Record<string, string>;
  correctChoice: string | null;
};

type ImportWarning = {
  source: string;
  reason: string;
  severity: "info" | "warning" | "critical";
};

type ImportResponse = {
  status: "success" | "partial_success" | "empty_result";
  questions: ParsedQuestion[];
  warnings: ImportWarning[];
};

// Row in the editable preview
type PreviewRow = {
  id: string;          // client-only key
  number: number;
  sourceLabel: string;
  prompt: string;
  choices: { key: string; text: string }[];
  correctChoice: string | null;
  suggestedChoice?: string;             // AI recommendation — ephemeral, never sent to DB
  previousCorrectChoice?: string | null; // snapshot before Accept, restored on Undo
  // AI tag fields — ephemeral, never sent directly to DB
  aiTopic?: string | null;
  aiDifficulty?: string | null;
  aiCognitiveLevel?: string | null;
};

type SuggestionStatus = "suggested" | "accepted" | "rejected";

type SuggestWarning = {
  id?: string;
  chunk: number;
  reason: string;
};

type SuggestResponse = {
  suggestions: { id: string; suggestedChoice: string | null }[];
  warnings: SuggestWarning[];
};

type TagWarning = {
  id?: string;
  chunk: number;
  reason: string;
};

type TagResponse = {
  tags: { id: string; topic: string | null; aiDifficulty: string | null; aiCognitiveLevel: string | null }[];
  warnings: TagWarning[];
};

type MergeMode = "replace" | "append";

// Minimal shape of existing questions needed for append merge
type ExistingQ = {
  number: number;
  prompt: string;
  choiceA: string; choiceB: string; choiceC: string;
  choiceD: string; choiceE: string;
  correctChoice: string;
  topic: string;
  choicesMeta?: string;
  aiDifficulty?: string;
  aiCognitiveLevel?: string;
};

interface Props {
  examId: string;
  existingRows: ExistingQ[];
  totalItems: number;
  onClose: () => void;
  onComplete: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function uid(): string {
  return crypto.randomUUID();
}

function parsedToPreview(q: ParsedQuestion, idx: number): PreviewRow {
  const choices = Object.entries(q.choices).map(([key, text]) => ({ key, text }));
  return { id: uid(), number: idx + 1, sourceLabel: `Question ${idx + 1}`, prompt: q.prompt, choices, correctChoice: q.correctChoice };
}

function nextChoiceKey(existing: { key: string }[]): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const used = new Set(existing.map((c) => c.key.toUpperCase()));
  for (const l of letters) { if (!used.has(l)) return l; }
  return `Z${existing.length}`;
}

function previewRowToSavePayload(row: PreviewRow, number: number) {
  const choiceMap: Record<string, string> = {};
  row.choices.forEach(({ key, text }) => { choiceMap[key.toUpperCase()] = text; });

  // Default correctChoice to first choice key if null
  const correctChoice = (row.correctChoice ?? row.choices[0]?.key ?? "A").toUpperCase();

  // Import context: no faculty-entered topic field in the modal.
  // Use aiTopic if the user ran "Generate AI Tags", otherwise omit.
  const topic = row.aiTopic ?? undefined;

  return {
    number,
    prompt: row.prompt,
    choiceA: choiceMap["A"] ?? "",
    choiceB: choiceMap["B"] ?? "",
    choiceC: choiceMap["C"] ?? "",
    choiceD: choiceMap["D"] ?? "",
    choiceE: choiceMap["E"] ?? "",
    correctChoice,
    choicesMeta: JSON.stringify({ choices: choiceMap }),
    topic,
    aiDifficulty: row.aiDifficulty ?? undefined,
    aiCognitiveLevel: row.aiCognitiveLevel ?? undefined,
  };
}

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

// ── Validation ────────────────────────────────────────────────────────────────

type BlockingIssue = { rowId: string; label: string; type: "empty_prompt" | "too_few_choices" };

function validatePreview(rows: PreviewRow[]): {
  blocking: BlockingIssue[];
  noAnswerCount: number;
} {
  const blocking: BlockingIssue[] = [];
  let noAnswerCount = 0;

  rows.forEach((r, i) => {
    const label = `Question ${i + 1}`;
    if (!r.prompt.trim()) blocking.push({ rowId: r.id, label, type: "empty_prompt" });
    else if (r.choices.filter((c) => c.text.trim()).length < 2) {
      blocking.push({ rowId: r.id, label, type: "too_few_choices" });
    }
    if (!r.correctChoice) noAnswerCount++;
  });

  return { blocking, noAnswerCount };
}

// ── Component ─────────────────────────────────────────────────────────────────

type Phase = "upload" | "preview";

export function ImportQuestionsModal({ examId, existingRows, totalItems, onClose, onComplete }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("upload");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ImportWarning[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [mergeMode, setMergeMode] = useState<MergeMode>("replace");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const [showInfoWarnings, setShowInfoWarnings] = useState(false);
  const [suggestionStatus, setSuggestionStatus] = useState<Record<string, SuggestionStatus>>({});
  const [suggestState, setSuggestState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [suggestWarnings, setSuggestWarnings] = useState<SuggestWarning[]>([]);
  const [tagState, setTagState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [tagWarnings, setTagWarnings] = useState<TagWarning[]>([]);

  // ── Upload & parse ─────────────────────────────────────────────────────────

  async function handleParse() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    setParseError(null);
    setParsing(true);

    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch(`/api/exams/${examId}/import-questions`, {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setParseError(d.error ?? "Failed to parse file.");
        return;
      }

      const data: ImportResponse = await res.json();

      if (data.status === "empty_result") {
        setParseError("No questions could be detected. Check that the file follows the expected format.");
        return;
      }

      setWarnings(data.warnings);
      setPreviewRows(data.questions.map((q, i) => parsedToPreview(q, i)));
      setPhase("preview");
    } catch {
      setParseError("Network error. Please check your connection and try again.");
    } finally {
      setParsing(false);
    }
  }

  // ── Preview row editors ────────────────────────────────────────────────────

  function updateNumber(id: string, n: number) {
    const clamped = Math.max(1, Number.isNaN(n) ? 1 : n);
    setPreviewRows((rs) => rs.map((r) => r.id === id ? { ...r, number: clamped } : r));
  }

  function updatePrompt(id: string, prompt: string) {
    setPreviewRows((rs) => rs.map((r) => r.id === id ? { ...r, prompt } : r));
  }

  function updateChoiceText(id: string, key: string, text: string) {
    setPreviewRows((rs) => rs.map((r) =>
      r.id !== id ? r : { ...r, choices: r.choices.map((c) => c.key === key ? { ...c, text } : c) }
    ));
  }

  function addChoice(id: string) {
    setPreviewRows((rs) => rs.map((r) => {
      if (r.id !== id) return r;
      const key = nextChoiceKey(r.choices);
      return { ...r, choices: [...r.choices, { key, text: "" }] };
    }));
  }

  function removeChoice(id: string, key: string) {
    setPreviewRows((rs) => rs.map((r) => {
      if (r.id !== id) return r;
      const choices = r.choices.filter((c) => c.key !== key);
      const correctChoice = r.correctChoice === key ? (choices[0]?.key ?? null) : r.correctChoice;
      return { ...r, choices, correctChoice };
    }));
  }

  function setCorrectChoice(id: string, key: string) {
    setPreviewRows((rs) => rs.map((r) => r.id === id ? { ...r, correctChoice: key } : r));
  }

  function removeRow(id: string) {
    setPreviewRows((rs) => rs.filter((r) => r.id !== id));
  }

  // ── AI suggestions ─────────────────────────────────────────────────────────

  async function handleSuggest() {
    setSuggestState("loading");
    setSuggestWarnings([]);
    setSuggestionStatus({});
    const questions = previewRows.map((r) => ({
      id: r.id,
      prompt: r.prompt,
      choices: Object.fromEntries(r.choices.map((c) => [c.key, c.text])),
    }));
    setPreviewRows((rs) => rs.map((r) => ({ ...r, suggestedChoice: undefined, previousCorrectChoice: undefined })));
    try {
      const res = await fetch(`/api/exams/${examId}/suggest-answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setSuggestState("error");
        setSuggestWarnings([{ chunk: 0, reason: d.error ?? "AI suggestion request failed." }]);
        return;
      }
      const data: SuggestResponse = await res.json();
      setPreviewRows((rs) =>
        rs.map((r) => {
          const match = data.suggestions.find((s) => s.id === r.id);
          if (!match || match.suggestedChoice === null) return r;
          return { ...r, suggestedChoice: match.suggestedChoice };
        })
      );
      setSuggestionStatus((prev) => {
        const next = { ...prev };
        for (const s of data.suggestions) {
          if (s.suggestedChoice !== null) next[s.id] = "suggested";
        }
        return next;
      });
      setSuggestWarnings(data.warnings);
      setSuggestState("done");
    } catch {
      setSuggestState("error");
      setSuggestWarnings([{ chunk: 0, reason: "Network error. Please check your connection and try again." }]);
    }
  }

  async function handleTag() {
    setTagState("loading");
    setTagWarnings([]);
    // Snapshot inside the updater to avoid stale-closure bugs (same pattern as handleSuggest)
    let snapshot: PreviewRow[] = [];
    setPreviewRows((rs) => {
      const cleared = rs.map((r) => ({ ...r, aiTopic: undefined, aiDifficulty: undefined, aiCognitiveLevel: undefined }));
      snapshot = cleared;
      return cleared;
    });
    const questions = snapshot.map((r) => ({
      id: r.id,
      prompt: r.prompt,
      choices: Object.fromEntries(r.choices.map((c) => [c.key, c.text])),
    }));
    try {
      const res = await fetch(`/api/exams/${examId}/tag-questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setTagState("error");
        setTagWarnings([{ chunk: 0, reason: d.error ?? "AI tagging request failed." }]);
        return;
      }
      const data: TagResponse = await res.json();
      const tagMap = new Map(data.tags.map((t) => [t.id, t]));
      setPreviewRows((rs) =>
        rs.map((r) => {
          const match = tagMap.get(r.id);
          if (!match) return r;
          return {
            ...r,
            aiTopic: match.topic,
            aiDifficulty: match.aiDifficulty,
            aiCognitiveLevel: match.aiCognitiveLevel,
          };
        })
      );
      setTagWarnings(data.warnings);
      setTagState("done");
    } catch {
      setTagState("error");
      setTagWarnings([{ chunk: 0, reason: "Network error. Please check your connection and try again." }]);
    }
  }

  function acceptSuggestion(id: string) {
    setPreviewRows((rs) =>
      rs.map((r) => {
        if (r.id !== id || !r.suggestedChoice) return r;
        return { ...r, previousCorrectChoice: r.correctChoice, correctChoice: r.suggestedChoice };
      })
    );
    setSuggestionStatus((prev) => ({ ...prev, [id]: "accepted" }));
  }

  function rejectSuggestion(id: string) {
    setSuggestionStatus((prev) => ({ ...prev, [id]: "rejected" }));
  }

  function undoSuggestion(id: string) {
    setSuggestionStatus((prev) => {
      const wasAccepted = prev[id] === "accepted";
      if (wasAccepted) {
        setPreviewRows((rs) =>
          rs.map((r) =>
            r.id !== id
              ? r
              : { ...r, correctChoice: r.previousCorrectChoice ?? null, previousCorrectChoice: undefined }
          )
        );
      }
      return { ...prev, [id]: "suggested" };
    });
  }

  function acceptAllSuggestions() {
    const toAccept = new Set(
      Object.entries(suggestionStatus)
        .filter(([, s]) => s === "suggested")
        .map(([id]) => id)
    );
    setPreviewRows((rs) =>
      rs.map((r) => {
        if (!r.suggestedChoice || !toAccept.has(r.id)) return r;
        return { ...r, previousCorrectChoice: r.correctChoice, correctChoice: r.suggestedChoice };
      })
    );
    setSuggestionStatus((prev) => {
      const next = { ...prev };
      for (const id of toAccept) next[id] = "accepted";
      return next;
    });
  }

  // ── Commit ─────────────────────────────────────────────────────────────────

  async function handleCommit() {
    setSaveError(null);
    setSaving(true);

    try {
      let questionsToSave: (ReturnType<typeof previewRowToSavePayload> | (Omit<ReturnType<typeof previewRowToSavePayload>, "choicesMeta"> & { choicesMeta: string | undefined }))[];

      if (mergeMode === "replace") {
        questionsToSave = previewRows.map((r, i) => previewRowToSavePayload(r, i + 1));
      } else {
        // Append: preserve all existing rows, add imported after last number
        const lastNum = existingRows.reduce((max, r) => Math.max(max, r.number), 0);
        const existingPayload = existingRows.map((r) => ({
          number: r.number,
          prompt: r.prompt,
          choiceA: r.choiceA, choiceB: r.choiceB, choiceC: r.choiceC,
          choiceD: r.choiceD, choiceE: r.choiceE,
          correctChoice: r.correctChoice,
          choicesMeta: r.choicesMeta ?? undefined,
          topic: r.topic ?? undefined,
          aiDifficulty: r.aiDifficulty ?? undefined,
          aiCognitiveLevel: r.aiCognitiveLevel ?? undefined,
        }));
        const importedPayload = previewRows.map((r, i) => previewRowToSavePayload(r, lastNum + i + 1));
        questionsToSave = [...existingPayload, ...importedPayload];
      }

      const res = await fetch(`/api/exams/${examId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions: questionsToSave }),
      });

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setSaveError(d.error ?? "Failed to save questions.");
        return;
      }

      onComplete();
    } catch {
      setSaveError("Network error. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const { blocking, noAnswerCount } = validatePreview(previewRows);
  const criticalWarnings = warnings.filter((w) => w.severity === "critical");
  const infoWarnings = warnings.filter((w) => w.severity === "info");
  const importCount = mergeMode === "replace"
    ? previewRows.length
    : existingRows.length + previewRows.length;
  const exceedsTotal = importCount > totalItems;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Import Questions</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {phase === "upload" ? "Upload a PDF or CSV file to extract questions" : `${previewRows.length} question(s) extracted`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {phase === "preview" && (
              <button
                type="button"
                onClick={handleSuggest}
                disabled={suggestState === "loading" || saving}
                className="inline-flex items-center gap-1.5 text-xs font-medium border border-violet-200 bg-violet-50 text-violet-700 px-3 py-1.5 rounded-lg hover:bg-violet-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {suggestState === "loading" ? (
                  <>
                    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                    Generating…
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                    </svg>
                    Generate AI Suggestions
                  </>
                )}
              </button>
            )}
            {phase === "preview" && (
              <button
                type="button"
                onClick={handleTag}
                disabled={tagState === "loading" || saving}
                className="inline-flex items-center gap-1.5 text-xs font-medium border border-teal-200 bg-teal-50 text-teal-700 px-3 py-1.5 rounded-lg hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {tagState === "loading" ? (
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
                    {tagState === "done" ? "Regenerate AI Tags" : "Generate AI Tags"}
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
              aria-label="Close"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          {/* ── Phase 1: Upload ── */}
          {phase === "upload" && (
            <div className="space-y-4">
              <div
                className="border-2 border-dashed border-slate-200 dark:border-zinc-600 rounded-xl p-8 text-center cursor-pointer hover:border-brand-400 transition-colors"
                onClick={() => fileRef.current?.click()}
              >
                <svg className="w-8 h-8 mx-auto text-slate-300 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <p className="text-sm text-slate-500">Click to select a file</p>
                <p className="text-xs text-slate-400 mt-1">PDF (digital, not scanned) or CSV · Max 5 MB</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.csv,text/csv,application/pdf"
                  className="hidden"
                  onChange={() => { setParseError(null); setFileName(fileRef.current?.files?.[0]?.name ?? null); }}
                />
              </div>
              {fileName && (
                <p className="text-xs text-slate-500 text-center">{fileName}</p>
              )}
              {parseError && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{parseError}</p>
              )}
            </div>
          )}

          {/* ── Phase 2: Preview ── */}
          {phase === "preview" && (
            <div className="space-y-3">
              {/* Skipped entries */}
              {criticalWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setShowSkipped((v) => !v)}
                    className="flex items-center gap-2 w-full text-left text-xs font-medium text-amber-800"
                  >
                    <span>{criticalWarnings.length} skipped entr{criticalWarnings.length === 1 ? "y" : "ies"} (failed validation)</span>
                    <span className="ml-auto">{showSkipped ? "▲" : "▼"}</span>
                  </button>
                  {showSkipped && (
                    <ul className="mt-2 space-y-1">
                      {criticalWarnings.map((w, i) => (
                        <li key={i} className="text-xs text-amber-700">
                          <span className="font-medium">{w.source}:</span> {w.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Info notes banner (collapsed by default) */}
              {infoWarnings.length > 0 && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setShowInfoWarnings((v) => !v)}
                    className="flex items-center gap-2 w-full text-left text-xs font-medium text-blue-800"
                  >
                    <span>{infoWarnings.length} info note{infoWarnings.length === 1 ? "" : "s"}</span>
                    <span className="ml-auto">{showInfoWarnings ? "▲" : "▼"}</span>
                  </button>
                  {showInfoWarnings && (
                    <ul className="mt-2 space-y-1">
                      {infoWarnings.map((w, i) => (
                        <li key={i} className="text-xs text-blue-700">
                          <span className="font-medium">{w.source}:</span> {w.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Re-import notice — only relevant when existing questions already have tags */}
              {tagState === "idle" && existingRows.length > 0 && (
                <p className="text-xs text-amber-600">
                  Re-importing will reset AI tags from the previous import. Run &quot;Generate AI Tags&quot; to regenerate them.
                </p>
              )}

              {/* Tag warnings banner */}
              {tagWarnings.length > 0 && (
                <div className={`rounded-lg border px-4 py-3 text-xs ${tagState === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                  <p className="font-medium mb-1">
                    {tagState === "error" ? "AI tagging failed." : `AI tagging — ${tagWarnings.length} issue(s) encountered.`}
                  </p>
                  <ul className="space-y-0.5">
                    {tagWarnings.map((w, i) => <li key={i}>{w.reason}</li>)}
                  </ul>
                </div>
              )}

              {/* Preview rows */}
              {previewRows.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">
                  No questions remaining. Go back to re-parse your file or add questions manually.
                </p>
              )}
              {previewRows.map((row) => {
                const hasBlockingIssue = blocking.some((b) => b.rowId === row.id);
                return (
                  <div
                    key={row.id}
                    className={`rounded-xl border p-4 space-y-3 ${hasBlockingIssue ? "border-red-200 bg-red-50" : "border-slate-100 bg-white dark:bg-zinc-800"}`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="number"
                        min={1}
                        value={row.number}
                        onChange={(e) => updateNumber(row.id, parseInt(e.target.value, 10))}
                        className="w-10 text-xs font-mono text-slate-400 border-none outline-none bg-transparent focus:ring-0 p-0 text-right pt-1.5 shrink-0"
                      />
                      <input
                        type="text"
                        value={row.prompt}
                        onChange={(e) => updatePrompt(row.id, e.target.value)}
                        placeholder="Question prompt…"
                        className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 text-slate-800 dark:text-zinc-100 placeholder:text-slate-300"
                      />
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        className="text-slate-300 hover:text-red-500 transition-colors shrink-0"
                        aria-label="Remove question"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    {/* AI tag chips — read-only, shown after tagging */}
                    {(row.aiTopic || row.aiDifficulty || row.aiCognitiveLevel) && (
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        {row.aiTopic && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                            {row.aiTopic}
                          </span>
                        )}
                        {row.aiDifficulty && (
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${DIFFICULTY_CHIP[row.aiDifficulty] ?? "bg-slate-100 text-slate-600"}`}>
                            {row.aiDifficulty}
                          </span>
                        )}
                        {row.aiCognitiveLevel && (
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${COGNITIVE_CHIP[row.aiCognitiveLevel] ?? "bg-slate-100 text-slate-600"}`}>
                            {row.aiCognitiveLevel}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="space-y-1.5 pl-5">
                      {row.choices.map((c) => {
                        const isCorrect = row.correctChoice === c.key;
                        return (
                          <div key={c.key} className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${isCorrect ? "border-green-200 bg-green-50" : "border-slate-100"}`}>
                            <button
                              type="button"
                              onClick={() => setCorrectChoice(row.id, c.key)}
                              title="Set as correct answer"
                              className={`flex items-center justify-center w-5 h-5 rounded text-[11px] font-bold shrink-0 transition-colors ${isCorrect ? "bg-green-500 text-white" : "bg-slate-100 text-slate-400 hover:bg-slate-200"}`}
                            >
                              {c.key}
                            </button>
                            <input
                              type="text"
                              value={c.text}
                              onChange={(e) => updateChoiceText(row.id, c.key, e.target.value)}
                              placeholder={`Choice ${c.key}…`}
                              className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 p-0 text-slate-800 dark:text-zinc-100 placeholder:text-slate-300"
                            />
                            <button
                              type="button"
                              onClick={() => removeChoice(row.id, c.key)}
                              className="text-slate-200 hover:text-red-400 transition-colors"
                              aria-label={`Remove choice ${c.key}`}
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => addChoice(row.id)}
                        className="text-xs text-slate-400 hover:text-brand-600 transition-colors flex items-center gap-1"
                      >
                        <span>+</span> Add choice
                      </button>
                    </div>

                    {/* AI suggestion badge */}
                    {suggestionStatus[row.id] === "suggested" && row.suggestedChoice && (
                      <div className="flex items-center gap-2 pl-5 pt-1">
                        <span className="text-xs text-violet-600">
                          💡 AI suggests: <span className="font-semibold">[{row.suggestedChoice}]</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => acceptSuggestion(row.id)}
                          className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 hover:bg-green-200 transition-colors"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => rejectSuggestion(row.id)}
                          className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                    {suggestionStatus[row.id] === "accepted" && row.suggestedChoice && (
                      <div className="flex items-center gap-2 pl-5 pt-1">
                        <span className="text-xs text-green-600">✓ AI suggestion [{row.suggestedChoice}] accepted</span>
                        <button
                          type="button"
                          onClick={() => undoSuggestion(row.id)}
                          className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
                        >
                          Undo
                        </button>
                      </div>
                    )}
                    {suggestionStatus[row.id] === "rejected" && row.suggestedChoice && (
                      <div className="flex items-center gap-2 pl-5 pt-1">
                        <span className="text-xs text-slate-400">✗ AI suggestion [{row.suggestedChoice}] rejected</span>
                        <button
                          type="button"
                          onClick={() => undoSuggestion(row.id)}
                          className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
                        >
                          Undo
                        </button>
                      </div>
                    )}

                    {warnings.filter((w) => w.severity === "warning" && w.source === row.sourceLabel).map((w, i) => (
                      <p key={i} className="text-xs text-yellow-700 pl-5">{w.reason}</p>
                    ))}

                    {hasBlockingIssue && (
                      <p className="text-xs text-red-600 pl-5">
                        {blocking.find((b) => b.rowId === row.id)?.type === "empty_prompt"
                          ? "Prompt is required."
                          : "At least 2 choices are required."}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-slate-100 dark:border-zinc-700 px-5 py-4 space-y-3">
          {phase === "upload" && (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button onClick={handleParse} disabled={parsing}>
                {parsing ? "Parsing…" : "Parse file"}
              </Button>
            </div>
          )}

          {phase === "preview" && (
            <>
              {/* AI suggestion warning banner */}
              {suggestWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
                  <p className="text-xs font-medium text-amber-800">
                    {suggestState === "error"
                      ? "AI suggestions failed — please try again."
                      : `AI suggestions incomplete — ${suggestWarnings.length} issue(s) encountered. Affected questions show no suggestion.`}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {suggestWarnings.map((w, i) => (
                      <li key={i} className="text-xs text-amber-700">{w.reason}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Bulk accept all suggestions */}
              {suggestState === "done" && Object.values(suggestionStatus).some((s) => s === "suggested") && (
                <button
                  type="button"
                  onClick={acceptAllSuggestions}
                  className="w-full text-sm font-medium border border-violet-200 bg-violet-50 text-violet-700 px-4 py-2 rounded-lg hover:bg-violet-100 transition-colors"
                >
                  Accept All Suggestions
                </button>
              )}

              {/* Merge mode */}
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="merge"
                    checked={mergeMode === "replace"}
                    onChange={() => setMergeMode("replace")}
                    className="accent-brand-600"
                  />
                  <span className="text-slate-700 dark:text-zinc-200">Replace all questions</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="merge"
                    checked={mergeMode === "append"}
                    onChange={() => setMergeMode("append")}
                    className="accent-brand-600"
                  />
                  <span className="text-slate-700 dark:text-zinc-200">Append after existing questions</span>
                </label>
              </div>

              {/* Validation summary */}
              {exceedsTotal && (
                <p className="text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
                  This will result in {importCount} questions, which exceeds the exam&apos;s item count ({totalItems}).
                </p>
              )}
              {noAnswerCount > 0 && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {noAnswerCount} question{noAnswerCount > 1 ? "s have" : " has"} no correct answer selected. You can set them in the editor after import.
                </p>
              )}
              {blocking.length > 0 && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {blocking.length} question{blocking.length > 1 ? "s have" : " has"} errors that must be fixed before importing.
                </p>
              )}
              {saveError && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{saveError}</p>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => { setPhase("upload"); setPreviewRows([]); setWarnings([]); }}>
                  Back
                </Button>
                <Button
                  onClick={handleCommit}
                  disabled={saving || blocking.length > 0 || previewRows.length === 0}
                >
                  {saving ? "Importing…" : `Import ${previewRows.length} question${previewRows.length !== 1 ? "s" : ""}`}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
