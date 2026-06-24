"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { ExamQualityResult } from "@/lib/analytics/types";

const FLAG_VARIANT: Record<string, "danger" | "warning" | "success" | "default"> = {
  too_difficult: "danger",
  too_easy:      "warning",
  healthy:       "success",
  unchecked:     "default",
};

export function AnalyticsQualityPanel({ qualityResults }: { qualityResults: ExamQualityResult[] }) {
  const totalFlagged = qualityResults.filter((r) => r.flaggedCount > 0).length;

  return (
    <div className="space-y-4">
      <p className="body-text">
        <span className="font-semibold text-slate-800 dark:text-zinc-100">{qualityResults.length}</span>
        {" exams analyzed · "}
        <span className="font-semibold text-slate-800 dark:text-zinc-100">{totalFlagged}</span>
        {" require attention"}
      </p>

      {qualityResults.length === 0 ? (
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">
              No exam data yet. Publish exams and collect student submissions to see quality metrics.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {qualityResults.map((exam) => (
            <ExamCard key={exam.examId} exam={exam} />
          ))}
        </div>
      )}
    </div>
  );
}

function ExamCard({ exam }: { exam: ExamQualityResult }) {
  const [expanded, setExpanded] = useState(false);
  const flagged = exam.questions.filter(
    (q) => q.flag === "too_easy" || q.flag === "too_difficult",
  );

  return (
    <Card>
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-zinc-700/30 transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-medium text-slate-800 dark:text-zinc-100 truncate">
            {exam.examTitle}
          </span>
          {exam.flaggedCount > 0 ? (
            <Badge variant="danger">{exam.flaggedCount} flagged</Badge>
          ) : (
            <Badge variant="success">healthy</Badge>
          )}
        </div>
        <span className="text-slate-400 text-xs ml-2 shrink-0">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-zinc-700">
          {flagged.length === 0 ? (
            <div className="px-4 py-3 text-sm text-slate-500 dark:text-zinc-400">
              All {exam.totalQuestions} questions are within the healthy difficulty range.
            </div>
          ) : (
            <div className="divide-y divide-slate-50 dark:divide-zinc-800">
              {flagged.map((q) => (
                <div key={q.number} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="text-slate-500 dark:text-zinc-400 w-12 shrink-0">Q{q.number}</span>
                  <Badge variant={FLAG_VARIANT[q.flag] ?? "default"}>
                    {q.flag.replace("_", " ")}
                  </Badge>
                  <span className="text-slate-600 dark:text-zinc-300 text-xs">{q.explanation}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
