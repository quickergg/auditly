import type { Insight, InsightKind } from "@/lib/insights/types";
import type { AnalyticsScope } from "@/lib/analytics/types";

type Props = {
  insights:        Insight[];
  scope:           AnalyticsScope;
  showEmptyState?: boolean;
};

const INSIGHT_LABELS: Record<InsightKind, string> = {
  pass_rate_drop:    "Pass Rate Drop",
  topic_weakness:    "Topic Weakness",
  publication_delay: "Results Not Released",
  risk_cluster:      "Students Needing Attention",
  exam_quality:      "Exam Quality Issues",
};

const INSIGHT_CTA: Record<InsightKind, string> = {
  pass_rate_drop:    "→ Review year-over-year data in Trends.",
  topic_weakness:    "→ Focus review sessions on these topics.",
  publication_delay: "→ Go to Results to release student scores.",
  risk_cluster:      "→ Review their recent scores in Analytics.",
  exam_quality:      "→ Check flagged questions in the Questions Editor.",
};

const SEVERITY_DOT: Record<string, string> = {
  critical: "bg-red-500",
  warning:  "bg-amber-500",
  info:     "bg-blue-500",
};

const SEVERITY_ROW: Record<string, string> = {
  critical: "bg-red-50 border border-red-200 dark:bg-red-900/10 dark:border-red-800",
  warning:  "bg-amber-50 border border-amber-200 dark:bg-amber-900/10 dark:border-amber-800",
  info:     "bg-blue-50 border border-blue-200 dark:bg-blue-900/10 dark:border-blue-800",
};

const SEVERITY_BADGE: Record<string, string> = {
  critical: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  warning:  "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  info:     "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
};

const SEVERITY_LABEL: Record<string, string> = {
  critical: "Critical",
  warning:  "Warning",
  info:     "Info",
};

function getWording(insight: Insight, scope: AnalyticsScope): string {
  const { kind, data } = insight;

  if (kind === "risk_cluster") {
    const d = data as { count: number; total: number };
    const inScope = scope.type === "exam" || scope.type === "class";
    return inScope
      ? `${d.count} of ${d.total} students in this scope need attention.`
      : `${d.count} of ${d.total} students need attention.`;
  }

  if (kind === "publication_delay") {
    const d = data as { rate: number; unpublishedCount: number; totalActive: number };
    return `${d.unpublishedCount} of ${d.totalActive} exams have scores not yet released to students.`;
  }

  if (kind === "exam_quality") {
    const d = data as { affectedExamCount: number; totalExamCount: number };
    return `${d.affectedExamCount} of ${d.totalExamCount} exams have flagged questions.`;
  }

  if (kind === "pass_rate_drop") {
    const d = data as { drop: number; currentRate: number; previousRate: number; currentYear: string; previousYear: string };
    return `Pass rate dropped ${Math.round(d.drop)}pp from ${d.previousYear} (${Math.round(d.previousRate)}%) to ${d.currentYear} (${Math.round(d.currentRate)}%).`;
  }

  if (kind === "topic_weakness") {
    const d = data as { weakTopics: Array<{ topic: string }> };
    const names = d.weakTopics.map((t) => t.topic).join(", ");
    return `${d.weakTopics.length} topic${d.weakTopics.length > 1 ? "s" : ""} below passing threshold: ${names}.`;
  }

  return "";
}

export function InsightsPanel({ insights, scope, showEmptyState = false }: Props) {
  if (insights.length === 0) {
    if (!showEmptyState) return null;
    return (
      <div className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-4">
        <h2 className="card-title mb-3">Alerts</h2>
        <p className="text-sm text-slate-500 dark:text-zinc-400">No active alerts — all metrics are within normal range.</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-4">
      <h2 className="card-title mb-3">Alerts</h2>
      <div className="flex flex-col gap-2">
        {insights.map((insight) => (
          <div
            key={insight.id}
            className={`flex items-start gap-3 rounded-md p-3 ${SEVERITY_ROW[insight.severity] ?? ""}`}
          >
            <span
              className={`mt-1 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[insight.severity] ?? "bg-slate-400"}`}
            />
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium text-slate-800 dark:text-zinc-100">
                {INSIGHT_LABELS[insight.kind]}
              </span>
              <p className="text-sm text-slate-600 dark:text-zinc-300 mt-0.5">
                {getWording(insight, scope)}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                {INSIGHT_CTA[insight.kind]}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY_BADGE[insight.severity] ?? ""}`}
            >
              {SEVERITY_LABEL[insight.severity] ?? insight.severity}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
