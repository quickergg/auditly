import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getStudentRisk } from "@/lib/analytics/getAnalytics";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";
import type { StudentRiskEntry } from "@/lib/analytics/types";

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

const TREND_LABEL: Record<string, string> = {
  improving:         "↗ Improving",
  stable:            "→ Stable",
  declining:         "↘ Declining",
  insufficient_data: "—",
};

const TREND_COLOR: Record<string, string> = {
  improving:         "text-green-600 dark:text-green-400",
  stable:            "text-slate-500 dark:text-zinc-400",
  declining:         "text-red-500 dark:text-red-400",
  insufficient_data: "text-slate-400 dark:text-zinc-500",
};

export default async function StudentMonitoringPage() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const facultyId = user.facultyId;

  const [riskReport, totalStudents] = await Promise.all([
    getStudentRisk({ type: "faculty", facultyId }),
    prisma.studentProfile.count({
      where: { enrollments: { some: { class: { facultyId } } } },
    }),
  ]);

  const totalFlagged =
    riskReport.highRisk.length + riskReport.atRisk.length + riskReport.declining.length;
  const goodStanding = Math.max(0, totalStudents - totalFlagged - riskReport.noActivity.length);

  const sections: { label: string; entries: StudentRiskEntry[] }[] = [
    { label: "High Risk",  entries: riskReport.highRisk },
    { label: "At Risk",    entries: riskReport.atRisk },
    { label: "Declining",  entries: riskReport.declining },
  ];

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">Student Monitoring</h1>
          <p className="body-text mt-0.5">
            {totalFlagged > 0
              ? `${totalFlagged} student${totalFlagged !== 1 ? "s" : ""} need${totalFlagged === 1 ? "s" : ""} attention`
              : "All students are currently on track"}
          </p>
        </div>
        {totalFlagged > 0 && (
          <a
            href="/api/faculty/exports/at-risk-students"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export CSV
          </a>
        )}
      </div>

      {/* Content */}
      {totalFlagged === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              }
              title="All students on track"
              message="No students are currently flagged for risk."
            />
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-6">
          {sections.map(({ label, entries }) =>
            entries.length === 0 ? null : (
              <div key={label} className="space-y-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">{label}</h2>
                  <Badge variant={RISK_VARIANT[entries[0].riskLevel]}>{entries.length}</Badge>
                </div>
                <div className="space-y-2">
                  {entries.map((entry) => (
                    <StudentCard key={entry.studentId} entry={entry} />
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Good Standing — quiet footer summary */}
      {totalStudents > 0 && (
        <div className="flex items-center gap-2 pt-4 border-t border-slate-100 dark:border-zinc-800">
          <svg className="w-4 h-4 text-green-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="text-sm text-slate-500 dark:text-zinc-400">
            <span className="font-semibold text-slate-700 dark:text-zinc-200">{goodStanding}</span>
            {" "}student{goodStanding !== 1 ? "s" : ""} in good standing
            {riskReport.noActivity.length > 0 && (
              <> · <span className="font-semibold text-slate-700 dark:text-zinc-200">{riskReport.noActivity.length}</span> no activity</>
            )}
          </span>
        </div>
      )}

    </div>
  );
}

function StudentCard({ entry }: { entry: StudentRiskEntry }) {
  const trend = entry.stats.trend;

  return (
    <Card>
      <CardBody>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="font-semibold text-sm text-slate-800 dark:text-zinc-100">
                {entry.studentName}
              </span>
              <span className="font-mono text-xs text-slate-400">{entry.studentNumber}</span>
              <Badge variant={RISK_VARIANT[entry.riskLevel]}>
                {RISK_LABEL[entry.riskLevel]}
              </Badge>
            </div>
            {entry.reasons.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {entry.reasons.map((r) => (
                  <span
                    key={r}
                    className="inline-block text-xs bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 rounded-full px-2.5 py-0.5"
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="shrink-0 text-right">
            {entry.stats.avgPercent !== null && (
              <p className="text-sm font-semibold tabular-nums text-slate-800 dark:text-zinc-100">
                {Math.round(entry.stats.avgPercent)}%
              </p>
            )}
            <p className={`text-xs font-medium ${TREND_COLOR[trend] ?? "text-slate-400"}`}>
              {TREND_LABEL[trend] ?? "—"}
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
