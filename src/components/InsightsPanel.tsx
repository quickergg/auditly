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
  publication_delay: "Publication Delay",
  risk_cluster:      "At-Risk Students",
  exam_quality:      "Exam Quality Issues",
};

const SEVERITY_DOT: Record<string, string> = {
  critical: "bg-red-500",
  warning:  "bg-amber-500",
  info:     "bg-blue-500",
};

const SEVERITY_ROW: Record<string, string> = {
  critical: "bg-red-50 border border-red-200",
  warning:  "bg-amber-50 border border-amber-200",
  info:     "bg-blue-50 border border-blue-200",
};

const SEVERITY_BADGE: Record<string, string> = {
  critical: "bg-red-100 text-red-700",
  warning:  "bg-amber-100 text-amber-700",
  info:     "bg-blue-100 text-blue-700",
};

function getWording(insight: Insight, scope: AnalyticsScope): string {
  const { kind, data } = insight;

  if (kind === "risk_cluster") {
    const d = data as { count: number; total: number };
    const inScope = scope.type === "exam" || scope.type === "class";
    return inScope
      ? `${d.count} of ${d.total} students in this scope are at risk.`
      : `${d.count} of ${d.total} students are at risk.`;
  }

  if (kind === "publication_delay") {
    const d = data as { rate: number; unpublishedCount: number; totalActive: number };
    return `${d.unpublishedCount} of ${d.totalActive} exams have unpublished results (${Math.round(100 - d.rate)}% unpublished).`;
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
    return `${d.weakTopics.length} topic${d.weakTopics.length > 1 ? "s" : ""} below threshold: ${names}.`;
  }

  return "";
}

export function InsightsPanel({ insights, scope, showEmptyState = false }: Props) {
  if (insights.length === 0) {
    if (!showEmptyState) return null;
    return (
      <div className="rounded-lg border bg-white p-4">
        <p className="text-sm font-semibold text-gray-700 mb-3">Insights</p>
        <p className="text-sm text-gray-500">No active alerts.</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-sm font-semibold text-gray-700 mb-3">Insights</p>
      <div className="flex flex-col gap-2">
        {insights.map((insight) => (
          <div
            key={insight.id}
            className={`flex items-start gap-3 rounded-md p-3 ${SEVERITY_ROW[insight.severity] ?? ""}`}
          >
            <span
              className={`mt-1 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[insight.severity] ?? "bg-gray-400"}`}
            />
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium text-gray-800">
                {INSIGHT_LABELS[insight.kind]}
              </span>
              <p className="text-sm text-gray-600 mt-0.5">
                {getWording(insight, scope)}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${SEVERITY_BADGE[insight.severity] ?? ""}`}
            >
              {insight.severity}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
