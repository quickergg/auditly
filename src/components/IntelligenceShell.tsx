// src/components/IntelligenceShell.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type {
  StudentRiskReport, StudentRiskEntry,
  TopicMasteryResult, MasteryEntry,
  ExamQualityResult,
  TagTrendResult, TagTrendsResult,
} from "@/lib/analytics/types";

type AllStudent = { id: string; firstName: string; lastName: string; studentNumber: string };
type Tab = "students" | "topics" | "difficulty" | "cognitive" | "quality";

type Props = {
  riskReport:     StudentRiskReport;
  mastery:        TopicMasteryResult;
  qualityResults: ExamQualityResult[];
  allStudents:    AllStudent[];
  tagTrends?:     TagTrendsResult;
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

export function IntelligenceShell({ riskReport, mastery, qualityResults, allStudents, tagTrends }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("students");
  const [showAll, setShowAll] = useState(false);

  const tabs: [Tab, string][] = [
    ["students",   "Students"],
    ["topics",     "Topics"],
    ["difficulty", "Difficulty"],
    ["cognitive",  "Cognitive"],
    ["quality",    "Exam Quality"],
  ];

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-0 border-b border-slate-200 dark:border-zinc-700 overflow-x-auto">
        {tabs.map(([tab, label]) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
              activeTab === tab
                ? "border-brand-600 text-brand-700 dark:text-brand-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-zinc-400 hover:border-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "students" && (
        <RiskTab report={riskReport} showAll={showAll} onToggle={setShowAll} allStudents={allStudents} />
      )}
      {activeTab === "topics" && (
        <SingleMasteryTab
          entries={mastery.topicMastery}
          label="Topics"
          emptyMessage="No topic tags found. Add topics to questions to see this breakdown."
          tagTrend={tagTrends?.topicTrend}
        />
      )}
      {activeTab === "difficulty" && (
        <SingleMasteryTab
          entries={mastery.difficultyMastery}
          label="Difficulty"
          emptyMessage="No difficulty tags found. Tag questions with Easy / Medium / Hard to see this breakdown."
          tagTrend={tagTrends?.difficultyTrend}
        />
      )}
      {activeTab === "cognitive" && (
        <SingleMasteryTab
          entries={mastery.cognitiveMastery}
          label="Cognitive Level"
          emptyMessage="No cognitive level tags found. Tag questions with Bloom's levels to see this breakdown."
          tagTrend={tagTrends?.cognitiveTrend}
        />
      )}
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

      <div className="pt-1">
        <Link
          href="/faculty/students"
          className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
        >
          View Student Monitoring →
        </Link>
      </div>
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

// ── Single-dimension Mastery Tab ─────────────────────────────────────────────

function accColor(accuracy: number): string {
  if (accuracy < 0.6)  return "text-red-600 dark:text-red-400";
  if (accuracy < 0.75) return "text-amber-600 dark:text-amber-400";
  return "text-green-600 dark:text-green-400";
}

function AccCell({ entry }: { entry: MasteryEntry | undefined }) {
  if (!entry) return <span className="text-slate-400">—</span>;
  return (
    <span className={`tabular-nums font-semibold ${accColor(entry.accuracy)}`}>
      {entry.smallSample && <span className="text-slate-400 mr-0.5">~</span>}
      {Math.round(entry.accuracy * 100)}%
    </span>
  );
}

function YearOnYearSection({ tagTrend }: { tagTrend: TagTrendResult }) {
  if (tagTrend.years.length < 2) return null;

  const recentYears = tagTrend.years.slice(-2);
  const [prevYear, lastYear] = recentYears;

  const prevMap = new Map(prevYear.entries.map((e) => [e.label, e]));
  const lastMap = new Map(lastYear.entries.map((e) => [e.label, e]));

  const allLabels = [
    ...new Set([
      ...prevYear.entries.map((e) => e.label),
      ...lastYear.entries.map((e) => e.label),
    ]),
  ].sort();

  const rows = allLabels
    .map((label) => {
      const prev  = prevMap.get(label);
      const last  = lastMap.get(label);
      const delta =
        prev !== undefined && last !== undefined
          ? (last.accuracy - prev.accuracy) * 100
          : null;
      return { label, prev, last, delta };
    })
    .sort((a, b) => {
      const aAcc = a.last?.accuracy ?? null;
      const bAcc = b.last?.accuracy ?? null;
      if (aAcc === null && bAcc === null) return a.label.localeCompare(b.label);
      if (aAcc === null) return 1;
      if (bAcc === null) return -1;
      return aAcc - bAcc;
    });

  return (
    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-zinc-700">
      <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 mb-2">
        Year-over-Year · {prevYear.yearLabel} → {lastYear.yearLabel}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 dark:text-zinc-400">
              <th className="pb-1.5 font-medium pr-4">Label</th>
              <th className="pb-1.5 font-medium tabular-nums pr-4">{prevYear.yearLabel}</th>
              <th className="pb-1.5 font-medium tabular-nums pr-4">{lastYear.yearLabel}</th>
              <th className="pb-1.5 font-medium">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 dark:divide-zinc-800">
            {rows.map((row) => (
              <tr key={row.label}>
                <td className="py-1 pr-4 text-slate-700 dark:text-zinc-200">{row.label}</td>
                <td className="py-1 pr-4"><AccCell entry={row.prev} /></td>
                <td className="py-1 pr-4"><AccCell entry={row.last} /></td>
                <td className={`py-1 tabular-nums font-semibold ${
                  row.delta === null ? "text-slate-400" :
                  row.delta > 2     ? "text-green-600 dark:text-green-400" :
                  row.delta < -2    ? "text-red-600 dark:text-red-400"    :
                  "text-slate-500 dark:text-zinc-400"
                }`}>
                  {row.delta === null
                    ? "—"
                    : `${row.delta > 0 ? "↑ +" : row.delta < 0 ? "↓ " : "→ "}${row.delta.toFixed(1)}pp`
                  }
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SingleMasteryTab({
  entries,
  label,
  emptyMessage,
  tagTrend,
}: {
  entries:  MasteryEntry[] | null;
  label:    string;
  emptyMessage: string;
  tagTrend?: TagTrendResult | null;
}) {
  if (!entries) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">{emptyMessage}</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500 dark:text-zinc-400">
        {label} accuracy across all submitted attempts · lowest first
      </p>
      <Card>
        <div className="divide-y divide-slate-50 dark:divide-zinc-800">
          {entries.map((e) => (
            <div key={e.label} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-slate-700 dark:text-zinc-200">
                {e.smallSample && <span className="text-slate-400 mr-1">~</span>}
                {e.label}
              </span>
              <span className={`font-mono text-xs tabular-nums font-semibold ${
                e.accuracy < 0.6 ? "text-red-600 dark:text-red-400" :
                e.accuracy < 0.75 ? "text-amber-600 dark:text-amber-400" :
                "text-green-600 dark:text-green-400"
              }`}>
                {Math.round(e.accuracy * 100)}%
              </span>
              <span className="text-xs text-slate-400">({e.answerCount})</span>
              {e.smallSample && (
                <span className="text-xs text-amber-600 dark:text-amber-400">small sample</span>
              )}
            </div>
          ))}
        </div>

        {tagTrend && (
          <div className="px-4 pb-3">
            <YearOnYearSection tagTrend={tagTrend} />
          </div>
        )}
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
