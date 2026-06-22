"use client";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAnswerPanel } from "./InlineAnswerPanel";
import { OmrUploadModal } from "./OmrUploadModal";
import { OmrReviewTable, type EnrolledStudent } from "./OmrReviewTable";
import { SingleScanUploadButton } from "./SingleScanUploadButton";

type AttemptStatus = "IN_PROGRESS" | "SUBMITTED";

type Row = {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  attempt: {
    id: string;
    status: AttemptStatus;
    score: number | null;
    percent: number | null;
    passed: boolean | null;
    answers: { questionId: string; chosen: string | null }[];
  } | null;
};

type Question = { id: string; number: number };

interface Props {
  examId: string;
  examStatus: "DRAFT" | "PUBLISHED" | "CLOSED";
  passingPercent: number;
  totalItems: number;
  questions: Question[];
  rows: Row[];
  enrolledStudents: EnrolledStudent[];
}

export function RosterTable({
  examId,
  examStatus,
  passingPercent,
  totalItems,
  questions,
  rows: initialRows,
  enrolledStudents,
}: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [prefillMap, setPrefillMap] = useState<Record<string, Record<string, string | null>>>({});
  const [search, setSearch] = useState("");
  const [unscoredOnly, setUnscoredOnly] = useState(false);
  // Optimistic results after inline submission (until page refresh)
  const [localResults, setLocalResults] = useState<
    Map<string, { attemptId: string; score: number; percent: number; passed: boolean }>
  >(new Map());
  const [showOmrModal, setShowOmrModal] = useState(false);
  const [completedUploadId, setCompletedUploadId] = useState<string | null>(null);
  const [showReviewTable, setShowReviewTable] = useState(false);

  function mergedRow(r: Row): Row {
    const local = localResults.get(r.studentId);
    if (!local) return r;
    return {
      ...r,
      attempt: {
        id: local.attemptId,
        status: "SUBMITTED",
        score: local.score,
        percent: local.percent,
        passed: local.passed,
        answers: r.attempt?.answers ?? [],
      },
    };
  }

  function handleSubmitted(
    studentId: string,
    attemptId: string,
    score: number,
    percent: number,
    passed: boolean
  ) {
    const updated = new Map(localResults).set(studentId, { attemptId, score, percent, passed });
    setLocalResults(updated);
    setExpandedId(null);

    // Auto-advance: open next unscored student after a brief pause
    const currentIdx = initialRows.findIndex((r) => r.studentId === studentId);
    for (let i = currentIdx + 1; i < initialRows.length; i++) {
      const r = initialRows[i];
      const alreadyScored =
        updated.has(r.studentId) || r.attempt?.status === "SUBMITTED";
      if (!alreadyScored) {
        setTimeout(() => setExpandedId(r.studentId), 450);
        break;
      }
    }
  }

  const allRows = initialRows.map(mergedRow);
  const submittedCount = allRows.filter((r) => r.attempt?.status === "SUBMITTED").length;
  const total = allRows.length;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((r) => {
      if (unscoredOnly && r.attempt?.status === "SUBMITTED") return false;
      if (!q) return true;
      return (
        r.studentNumber.toLowerCase().includes(q) ||
        r.firstName.toLowerCase().includes(q) ||
        r.lastName.toLowerCase().includes(q)
      );
    });
  }, [allRows, search, unscoredOnly]);

  return (
    <div className="space-y-3">
      {/* Progress summary */}
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-500">
          <span className="font-semibold text-slate-900 dark:text-zinc-100">{submittedCount}</span> of {total} scored
        </span>
        {submittedCount === total && total > 0 && (
          <span className="text-green-700 font-medium text-xs">All students scored ✓</span>
        )}
        {submittedCount > 0 && submittedCount < total && (
          <span className="text-xs text-slate-400">
            {total - submittedCount} remaining
          </span>
        )}
      </div>

      {/* Search + filter toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or student #…"
          className="flex-1 min-w-0 text-sm border border-slate-300 rounded-md px-3 py-1.5 outline-none focus:ring-2 focus:ring-slate-400 focus:border-transparent"
        />
        <button
          onClick={() => setUnscoredOnly((v) => !v)}
          className={`text-xs px-3 py-1.5 rounded-md border font-medium transition-colors ${
            unscoredOnly
              ? "bg-amber-100 border-amber-300 text-amber-800"
              : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          Unscored only
        </button>
        {examStatus !== "DRAFT" && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowOmrModal(true)}
          >
            Scan Upload
          </Button>
        )}
      </div>

      {/* OMR upload complete — show Review Results button */}
      {completedUploadId && !showReviewTable && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-brand-50 border border-brand-200 rounded-lg text-sm">
          <div className="flex items-center gap-2">
            <span className="text-brand-600">✓</span>
            <span className="text-brand-900 font-medium">Scan upload complete</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowReviewTable(true)}
            >
              Review Results →
            </Button>
            <button
              onClick={() => setCompletedUploadId(null)}
              className="text-brand-400 hover:text-brand-600 transition-colors"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Roster list */}
      <div className="rounded-lg border border-slate-200 dark:border-zinc-700 overflow-hidden divide-y divide-slate-100 dark:divide-zinc-700 bg-white dark:bg-zinc-800">
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500 p-6 text-center">
            No students enrolled in this class yet.
          </p>
        ) : (
          rows.map((r) => {
            const isExpanded = expandedId === r.studentId;
            const scored = r.attempt?.status === "SUBMITTED";
            const inProgress = r.attempt?.status === "IN_PROGRESS";
            const canEncode = examStatus === "PUBLISHED" || examStatus === "CLOSED";

            return (
              <div key={r.studentId}>
                {/* Row header */}
                <div
                  className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                    canEncode || scored ? "cursor-pointer" : ""
                  } ${
                    isExpanded
                      ? "bg-blue-50 dark:bg-blue-900/20"
                      : canEncode || scored
                      ? "bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700"
                      : "bg-white dark:bg-zinc-800"
                  }`}
                  onClick={() => {
                    if (canEncode || scored) {
                      setExpandedId(isExpanded ? null : r.studentId);
                    }
                  }}
                >
                  {/* Left: student info */}
                  <div className="flex-1 min-w-0 flex items-center gap-3 flex-wrap">
                    <span className="text-xs font-mono text-slate-400 shrink-0">
                      {r.studentNumber}
                    </span>
                    <span className="font-medium text-sm truncate">
                      {r.lastName}, {r.firstName}
                    </span>
                    {/* Status badge */}
                    {scored && (
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
                          r.attempt!.passed
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {r.attempt!.score}/{totalItems} &nbsp;·&nbsp;
                        {r.attempt!.percent?.toFixed(1)}% &nbsp;·&nbsp;
                        {r.attempt!.passed ? "PASS" : "FAIL"}
                      </span>
                    )}
                    {inProgress && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 shrink-0">
                        In progress
                      </span>
                    )}
                    {!r.attempt && (
                      <span className="text-xs text-slate-400 shrink-0">Not started</span>
                    )}
                  </div>

                  {/* Right: action button */}
                  <div className="shrink-0">
                    {!canEncode && !r.attempt ? (
                      <span className="text-xs text-slate-400">Activate first</span>
                    ) : scored ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setExpandedId(isExpanded ? null : r.studentId)}
                      >
                        {isExpanded ? "Close" : "Review"}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={isExpanded ? "secondary" : "primary"}
                        onClick={() => setExpandedId(isExpanded ? null : r.studentId)}
                      >
                        {isExpanded
                          ? "Close"
                          : inProgress
                          ? "Continue"
                          : "Encode answers"}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Accordion: inline answer panel */}
                {isExpanded && (
                  <>
                    <div className="px-4 pt-2 pb-1">
                      <SingleScanUploadButton
                        examId={examId}
                        studentId={r.studentId}
                        onPrefill={(rawAnswers) => {
                          setPrefillMap((prev) => ({ ...prev, [r.studentId]: rawAnswers }));
                        }}
                      />
                    </div>
                    <InlineAnswerPanel
                      examId={examId}
                      studentId={r.studentId}
                      questions={questions}
                      existingAttemptId={r.attempt?.id}
                      existingAnswers={r.attempt?.answers ?? []}
                      existingStatus={r.attempt?.status}
                      existingScore={r.attempt?.score}
                      existingPercent={r.attempt?.percent}
                      existingPassed={r.attempt?.passed}
                      passingPercent={passingPercent}
                      totalItems={totalItems}
                      onSubmitted={(attemptId, score, percent, passed) =>
                        handleSubmitted(r.studentId, attemptId, score, percent, passed)
                      }
                      prefillAnswers={prefillMap[r.studentId] ?? undefined}
                    />
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
      {showReviewTable && completedUploadId && (
        <OmrReviewTable
          uploadId={completedUploadId}
          enrolledStudents={enrolledStudents}
          onClose={() => {
            setShowReviewTable(false);
            setCompletedUploadId(null);
          }}
        />
      )}
      {showOmrModal && (
        <OmrUploadModal
          examId={examId}
          examStatus={examStatus}
          onComplete={(uploadId) => {
            setCompletedUploadId(uploadId);
          }}
          onClose={() => {
            setShowOmrModal(false);
            if (completedUploadId) setShowReviewTable(true);
          }}
        />
      )}
    </div>
  );
}
