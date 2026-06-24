"use client";
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Badge } from "@/components/ui/Badge";
import type { RosterStudent } from "./StudentRoster";

interface Attempt {
  attemptId: string;
  examId: string;
  examTitle: string;
  examStatus: string;
  totalItems: number;
  resultsPublished: boolean;
  attemptStatus: string;
  score: number | null;
  percent: number | null;
  passed: boolean | null;
  enteredAt: string | null;
}

type FetchState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; attempts: Attempt[] };

interface Props {
  student: RosterStudent;
  classId: string;
  onClose: () => void;
}

const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-pink-500",
  "bg-indigo-500",
];

function avatarColor(name: string): string {
  const hash = [...name].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

const RISK_VARIANT: Record<string, "danger" | "warning" | "default"> = {
  high_risk: "danger",
  at_risk: "warning",
  declining: "warning",
  no_activity: "default",
};

const RISK_LABEL: Record<string, string> = {
  high_risk: "Needs Attention",
  at_risk: "Needs Attention",
  declining: "Needs Attention",
  no_activity: "No Recent Activity",
};

export function StudentInfoModal({ student, classId, onClose }: Props) {
  const [state, setState] = useState<FetchState>({ status: "loading" });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    fetch(`/api/classes/${classId}/students/${student.studentId}/results`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setState({ status: "ready", attempts: data.attempts });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => { cancelled = true; };
  }, [classId, student.studentId]);

  const initials = (
    (student.firstName[0] ?? "") + (student.lastName[0] ?? "")
  ).toUpperCase();
  const color = avatarColor(student.firstName + student.lastName);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4 py-8"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-lg bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700 shrink-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Student Details
          </h2>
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

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 px-5 py-5 space-y-5">

          {/* Student profile */}
          <div className="flex items-start gap-4">
            <div
              className={clsx(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-full",
                "text-white text-sm font-semibold select-none",
                color,
              )}
              aria-hidden="true"
            >
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                {student.firstName} {student.lastName}
              </p>
              <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5 font-mono">
                {student.studentNumber}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                {student.yearLevel != null && (
                  <span>Year {student.yearLevel}</span>
                )}
                <span className="truncate">{student.email}</span>
              </div>
              {student.riskLevel ? (
                <div className="mt-2">
                  <Badge variant={RISK_VARIANT[student.riskLevel]}>
                    {RISK_LABEL[student.riskLevel]}
                  </Badge>
                </div>
              ) : (
                <div className="mt-2">
                  <Badge variant="success">Good Standing</Badge>
                </div>
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="border-t border-slate-100 dark:border-zinc-700" />

          {/* Exam results */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500 mb-3">
              Exam Results
            </p>

            {state.status === "loading" && (
              <div className="flex items-center justify-center py-8">
                <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}

            {state.status === "error" && (
              <p className="text-sm text-red-600 dark:text-red-400 py-4 text-center">
                Failed to load results.
              </p>
            )}

            {state.status === "ready" && state.attempts.length === 0 && (
              <p className="text-sm text-slate-400 dark:text-zinc-500 py-4 text-center">
                No exam submissions yet.
              </p>
            )}

            {state.status === "ready" && state.attempts.length > 0 && (
              <div className="space-y-2">
                {state.attempts.map((a) => (
                  <AttemptRow key={a.attemptId} attempt={a} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AttemptRow({ attempt }: { attempt: Attempt }) {
  const submitted = attempt.attemptStatus === "SUBMITTED";
  const dateStr = attempt.enteredAt
    ? new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <div className="rounded-xl border border-slate-100 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-700/40 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
            {attempt.examTitle}
          </p>
          {dateStr && (
            <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">
              {dateStr}
            </p>
          )}
        </div>

        <div className="shrink-0 flex flex-col items-end gap-1">
          {!submitted ? (
            <Badge variant="default">In Progress</Badge>
          ) : attempt.resultsPublished ? (
            <>
              <span
                className={clsx(
                  "text-lg font-bold tabular-nums leading-none",
                  (attempt.percent ?? 0) >= 75
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-red-500 dark:text-red-400",
                )}
              >
                {attempt.percent?.toFixed(1)}%
              </span>
              <Badge variant={attempt.passed ? "success" : "danger"} dot>
                {attempt.passed ? "Met Standard" : "Needs Support"}
              </Badge>
              {attempt.score != null && (
                <p className="text-xs text-slate-400 dark:text-zinc-500">
                  {attempt.score}/{attempt.totalItems}
                </p>
              )}
            </>
          ) : (
            <Badge variant="default">Pending Release</Badge>
          )}
        </div>
      </div>
    </div>
  );
}
