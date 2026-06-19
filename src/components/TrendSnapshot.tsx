import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";

type Props = {
  trends: InstitutionTrendsResult;
  viewHref: string;
};

export function TrendSnapshot({ trends, viewHref }: Props) {
  const activePoints = trends.dataPoints
    .filter((p) => p.activeExamCount > 0)
    .sort((a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime())
    .slice(-3);

  if (activePoints.length < 2) {
    return (
      <Card>
        <CardHeader><h2 className="card-title">Academic Trend</h2></CardHeader>
        <CardBody>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Not enough historical data to show trend direction yet.
          </p>
          <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            Requires at least 2 academic years with activity.
          </p>
        </CardBody>
      </Card>
    );
  }

  const first = activePoints[0];
  const last  = activePoints[activePoints.length - 1];
  // passRate is always a number (not null) when activeExamCount > 0 — guaranteed by buildInstitutionTrends
  const direction =
    last.passRate! > first.passRate! ? "↗ Improving"
    : last.passRate! < first.passRate! ? "↘ Declining"
    : "→ Stable";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <h2 className="card-title">Academic Trend</h2>
          <span className="text-sm font-medium text-slate-600 dark:text-zinc-400">{direction}</span>
        </div>
      </CardHeader>
      <CardBody>
        <div className="space-y-2">
          {activePoints.map((p, i) => (
            <div key={p.yearLabel} className="flex items-center justify-between">
              <span className="text-sm text-slate-600 dark:text-zinc-400">{p.yearLabel}</span>
              <span className={`text-sm font-semibold tabular-nums ${
                i === activePoints.length - 1
                  ? "text-slate-900 dark:text-zinc-100"
                  : "text-slate-500 dark:text-zinc-400"
              }`}>
                {p.passRate !== null ? `${Math.round(p.passRate)}%` : "—"}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-zinc-800">
          <Link href={viewHref} className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400">
            View Trends →
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
