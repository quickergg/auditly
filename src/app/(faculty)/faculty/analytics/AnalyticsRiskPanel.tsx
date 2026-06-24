"use client";
import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { StudentRiskReport, StudentRiskEntry } from "@/lib/analytics/types";

type AllStudent = { id: string; firstName: string; lastName: string; studentNumber: string };

const RISK_VARIANT: Record<StudentRiskEntry["riskLevel"], "danger" | "warning" | "default"> = {
  high_risk:   "danger",
  at_risk:     "warning",
  declining:   "warning",
  no_activity: "default",
};

const RISK_LABEL: Record<StudentRiskEntry["riskLevel"], string> = {
  high_risk:   "Needs Attention",
  at_risk:     "Needs Attention",
  declining:   "Needs Attention",
  no_activity: "No Recent Activity",
};

const SECTION_HEADERS: [keyof StudentRiskReport, string][] = [
  ["highRisk",   "Multiple Failures"],
  ["atRisk",     "At Risk"],
  ["declining",  "Declining Trend"],
  ["noActivity", "No Recent Activity"],
];

export function AnalyticsRiskPanel({
  riskReport,
  allStudents,
}: {
  riskReport:  StudentRiskReport;
  allStudents: AllStudent[];
}) {
  const [showAll, setShowAll] = useState(false);

  const totalFlagged =
    riskReport.highRisk.length + riskReport.atRisk.length +
    riskReport.declining.length + riskReport.noActivity.length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="body-text">
          {totalFlagged > 0 ? (
            <>
              <span className="font-semibold text-slate-800 dark:text-zinc-100">{totalFlagged}</span>
              {" "}student{totalFlagged !== 1 ? "s" : ""} flagged for attention
            </>
          ) : (
            "All students are currently on track."
          )}
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => setShowAll(e.target.checked)}
            className="rounded border-slate-300 dark:border-zinc-600 text-brand-600"
          />
          Show all students
        </label>
      </div>

      {totalFlagged === 0 && !showAll ? (
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">
              No students are currently flagged for attention.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-4">
          {SECTION_HEADERS.map(([key, label]) => {
            const entries = riskReport[key];
            if (entries.length === 0) return null;
            return (
              <div key={key} className="space-y-2">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-700 dark:text-zinc-200">{label}</p>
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
            );
          })}
        </div>
      )}

      {showAll && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-zinc-700">
          <p className="text-sm font-semibold text-slate-500 dark:text-zinc-400">
            All Students ({allStudents.length})
          </p>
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
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          View Student Monitoring
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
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
              <span
                key={r}
                className="inline-block text-xs bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 rounded-full px-2 py-0.5"
              >
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
