// src/app/(admin)/admin/intelligence/IntelligenceShell.tsx
"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type {
  StudentRiskReport, StudentRiskEntry,
  TopicMasteryResult, MasteryEntry,
  ExamQualityResult,
} from "@/lib/analytics/types";

type AllStudent = { id: string; firstName: string; lastName: string; studentNumber: string };
type Tab = "risk" | "mastery" | "quality";

type Props = {
  riskReport:     StudentRiskReport;
  mastery:        TopicMasteryResult;
  qualityResults: ExamQualityResult[];
  allStudents:    AllStudent[];
};

const RISK_VARIANT: Record<StudentRiskEntry["riskLevel"], "danger" | "warning" | "default"> = {
  high_risk:   "danger",
  at_risk:     "warning",
  declining:   "warning",
  no_activity: "default",
};

const RISK_LABEL: Record<StudentRiskEntry["riskLevel"], string> = {
  high_risk:   "High Risk",
  at_risk:     "At Risk",
  declining:   "Declining",
  no_activity: "No Activity",
};

export function IntelligenceShell({ riskReport, mastery, qualityResults, allStudents }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("risk");
  const [showAll, setShowAll] = useState(false);

  const tabs: [Tab, string][] = [
    ["risk",    "Student Risk"],
    ["mastery", "Topic Mastery"],
    ["quality", "Exam Quality"],
  ];

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-0 border-b border-slate-200 dark:border-zinc-700">
        {tabs.map(([tab, label]) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              activeTab === tab
                ? "border-brand-600 text-brand-700 dark:text-brand-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-zinc-400 hover:border-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "risk" && (
        <RiskTab report={riskReport} showAll={showAll} onToggle={setShowAll} allStudents={allStudents} />
      )}
      {activeTab === "mastery" && <MasteryTab mastery={mastery} />}
      {activeTab === "quality" && <QualityTab results={qualityResults} />}
    </div>
  );
}

// ── Risk Tab ─────────────────────────────────────────────────────────────────

function RiskTab({
  report,
  showAll,
  onToggle,
  allStudents,
}: {
  report: StudentRiskReport;
  showAll: boolean;
  onToggle: (v: boolean) => void;
  allStudents: AllStudent[];
}) {
  const totalFlagged =
    report.highRisk.length + report.atRisk.length +
    report.declining.length + report.noActivity.length;

  const sections: [string, string, StudentRiskEntry[]][] = [
    ["🔴", "High Risk",   report.highRisk],
    ["🟡", "At Risk",     report.atRisk],
    ["🟠", "Declining",   report.declining],
    ["⚪", "No Activity", report.noActivity],
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          {totalFlagged > 0 ? (
            <><span className="font-semibold text-slate-800 dark:text-zinc-100">{totalFlagged}</span>{" "}student{totalFlagged !== 1 ? "s" : ""} flagged for attention</>
          ) : (
            "All students are currently on track."
          )}
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-zinc-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => onToggle(e.target.checked)}
            className="rounded border-slate-300 dark:border-zinc-600 text-brand-600"
          />
          Show all students
        </label>
      </div>

      {totalFlagged === 0 && !showAll ? (
        <Card><CardBody><p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">All students are currently on track.</p></CardBody></Card>
      ) : (
        sections.map(([emoji, label, entries]) =>
          entries.length === 0 ? null : (
            <div key={label} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-base">{emoji}</span>
                <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">{label}</h3>
                <Badge variant="info">{entries.length}</Badge>
              </div>
              <Card>
                <div className="divide-y divide-slate-50 dark:divide-zinc-800">
                  {entries.map((e) => (
                    <RiskRow key={e.studentId} entry={e} />
                  ))}
                </div>
              </Card>
            </div>
          )
        )
      )}

      {showAll && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-zinc-700">
          <h3 className="text-sm font-semibold text-slate-500 dark:text-zinc-400">All Students ({allStudents.length})</h3>
          <Card>
            <div className="divide-y divide-slate-50 dark:divide-zinc-800">
              {allStudents.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="font-mono text-xs text-slate-400 w-24 shrink-0">{s.studentNumber}</span>
                  <span className="text-slate-700 dark:text-zinc-200">{s.lastName}, {s.firstName}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function RiskRow({ entry }: { entry: StudentRiskEntry }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm text-slate-800 dark:text-zinc-100">{entry.studentName}</span>
          <span className="font-mono text-xs text-slate-400">{entry.studentNumber}</span>
          <Badge variant={RISK_VARIANT[entry.riskLevel]}>{RISK_LABEL[entry.riskLevel]}</Badge>
        </div>
        {entry.reasons.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {entry.reasons.map((r) => (
              <span key={r} className="inline-block text-xs bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 rounded-full px-2 py-0.5">
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Mastery Tab ───────────────────────────────────────────────────────────────

function MasteryTab({ mastery }: { mastery: TopicMasteryResult }) {
  const allNull = !mastery.topicMastery && !mastery.difficultyMastery && !mastery.cognitiveMastery;

  if (allNull) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">
            No tagged question data available for this view yet.
          </p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        <span className="font-semibold text-slate-700 dark:text-zinc-200">{mastery.coverage.taggedAnswers}</span>
        {" of "}
        <span className="font-semibold text-slate-700 dark:text-zinc-200">{mastery.coverage.totalAnswers}</span>
        {" answers tagged"}
      </p>

      {mastery.topicMastery && (
        <MasterySection title="Topics" entries={mastery.topicMastery} />
      )}
      {mastery.difficultyMastery && (
        <MasterySection title="Difficulty" entries={mastery.difficultyMastery} />
      )}
      {mastery.cognitiveMastery && (
        <MasterySection title="Cognitive Level" entries={mastery.cognitiveMastery} />
      )}
    </div>
  );
}

function MasterySection({ title, entries }: { title: string; entries: MasteryEntry[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">{title}</h3>
      <Card>
        <div className="divide-y divide-slate-50 dark:divide-zinc-800">
          {entries.map((e) => (
            <div key={e.label} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-slate-700 dark:text-zinc-200">
                {e.smallSample && <span className="text-slate-400 mr-1">~</span>}
                {e.label}
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                {Math.round(e.accuracy * 100)}%
              </span>
              <span className="text-xs text-slate-400">({e.answerCount} ans)</span>
              {e.smallSample && (
                <span className="text-xs text-amber-600 dark:text-amber-400">(small sample)</span>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ── Quality Tab ───────────────────────────────────────────────────────────────

function QualityTab({ results }: { results: ExamQualityResult[] }) {
  const totalAnalyzed = results.length;
  const totalFlagged  = results.filter((r) => r.flaggedCount > 0).length;
  const flaggedExams  = results.filter((r) => r.flaggedCount > 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-zinc-400">
        <span className="font-semibold text-slate-800 dark:text-zinc-100">{totalAnalyzed}</span>
        {" exams analyzed · "}
        <span className="font-semibold text-slate-800 dark:text-zinc-100">{totalFlagged}</span>
        {" require attention"}
      </p>

      {flaggedExams.length === 0 ? (
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">
              All examined questions are within the healthy difficulty range.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {flaggedExams.map((exam) => (
            <ExamQualityCard key={exam.examId} exam={exam} />
          ))}
        </div>
      )}
    </div>
  );
}

const FLAG_VARIANT: Record<string, "danger" | "warning" | "success" | "default"> = {
  too_difficult: "danger",
  too_easy:      "warning",
  healthy:       "success",
  unchecked:     "default",
};

function ExamQualityCard({ exam }: { exam: ExamQualityResult }) {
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
          <span className="text-sm font-medium text-slate-800 dark:text-zinc-100 truncate">{exam.examTitle}</span>
          <Badge variant="danger">{exam.flaggedCount} flagged</Badge>
        </div>
        <span className="text-slate-400 text-xs ml-2">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-zinc-700 divide-y divide-slate-50 dark:divide-zinc-800">
          {flagged.map((q) => (
            <div key={q.number} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="text-slate-500 dark:text-zinc-400 w-12 shrink-0">Q{q.number}</span>
              <Badge variant={FLAG_VARIANT[q.flag] ?? "default"}>{q.flag.replace("_", " ")}</Badge>
              <span className="text-slate-600 dark:text-zinc-300 text-xs">{q.explanation}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
