// src/app/(admin)/admin/trends/page.tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { getInstitutionTrends } from "@/lib/analytics/getAnalytics";
import { computeSlope, TREND_SLOPE_THRESHOLD } from "@/lib/analytics/computeSlope";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/EmptyState";

// ── Helpers ───────────────────────────────────────────────────────────────────

type TrendDir = "up" | "down" | "stable" | "none";

function trendDir(values: (number | null)[]): TrendDir {
  const nonNull = values.filter((v): v is number => v !== null);
  if (nonNull.length < 3) return "none";
  const slope = computeSlope(nonNull);
  if (slope > TREND_SLOPE_THRESHOLD)  return "up";
  if (slope < -TREND_SLOPE_THRESHOLD) return "down";
  return "stable";
}

function TrendArrow({ dir }: { dir: TrendDir }) {
  if (dir === "none")   return null;
  if (dir === "up")     return <span className="text-green-600 dark:text-green-400 font-semibold ml-1">↑</span>;
  if (dir === "down")   return <span className="text-red-600 dark:text-red-400 font-semibold ml-1">↓</span>;
  return <span className="text-slate-400 font-semibold ml-1">→</span>;
}

function fmtPct(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)}%`;
}

function cellPct(v: number | null): string {
  if (v === null) return "—";
  if (v === 0)    return "0%";
  return `${v.toFixed(1)}%`;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function TrendsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const { dataPoints, yearsWithData } = await getInstitutionTrends();

  if (yearsWithData === 0) {
    return (
      <div className="space-y-6 max-w-3xl">
        <h1 className="page-title">Trends</h1>
        <Card>
          <CardBody>
            <EmptyState
              icon={
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
                </svg>
              }
              title="No trend data yet"
              message="Trends will appear once students complete exams."
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  const currentPoint = [...dataPoints].reverse().find((d) => d.activeExamCount > 0)!;

  const passRateDir = trendDir(dataPoints.map((d) => d.passRate));
  const avgScoreDir = trendDir(dataPoints.map((d) => d.avgScore));
  const pubRateDir  = trendDir(dataPoints.map((d) => d.publicationRate));

  return (
    <div className="space-y-6">
      <h1 className="page-title">Trends</h1>

      {/* Zone 1: Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">

        {/* Pass Rate */}
        <Card>
          <CardBody>
            <p className="caption-text mb-1">Pass Rate</p>
            <p className="metric-value tabular-nums">
              {fmtPct(currentPoint.passRate)}
              <TrendArrow dir={passRateDir} />
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · passing</p>
          </CardBody>
        </Card>

        {/* Avg Score */}
        <Card>
          <CardBody>
            <p className="caption-text mb-1">Avg Score</p>
            <p className="metric-value tabular-nums">
              {fmtPct(currentPoint.avgScore)}
              <TrendArrow dir={avgScoreDir} />
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · average</p>
          </CardBody>
        </Card>

        {/* Publication Rate */}
        <Card>
          <CardBody>
            <p className="caption-text mb-1">Publication Rate</p>
            <p className="metric-value tabular-nums">
              {fmtPct(currentPoint.publicationRate)}
              <TrendArrow dir={pubRateDir} />
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · published</p>
          </CardBody>
        </Card>

        {/* Exams Delivered — no trend arrow */}
        <Card>
          <CardBody>
            <p className="caption-text mb-1">Exams Delivered</p>
            <p className="metric-value tabular-nums">
              {currentPoint.activeExamCount}
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · descriptive</p>
          </CardBody>
        </Card>

      </div>

      {/* Zone 2: History table */}
      <Card>
        <CardHeader>
          <h2 className="card-title">Year-over-Year History</h2>
        </CardHeader>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <THead>
                <TR>
                  <TH>Academic Year</TH>
                  <TH>Exams Delivered</TH>
                  <TH>Active Exams</TH>
                  <TH>Pass Rate</TH>
                  <TH>Avg Score</TH>
                  <TH>Publication Rate</TH>
                </TR>
              </THead>
              <TBody>
                {[...dataPoints].reverse().map((d) => (
                  <TR key={d.yearLabel}>
                    <TD>
                      <span className="font-medium text-slate-800 dark:text-zinc-100">
                        {d.yearLabel}
                      </span>
                    </TD>
                    <TD>
                      <span className="tabular-nums">{d.examVolume}</span>
                    </TD>
                    <TD>
                      <span className="tabular-nums">{d.activeExamCount}</span>
                    </TD>
                    <TD>
                      <span className="tabular-nums">{cellPct(d.passRate)}</span>
                    </TD>
                    <TD>
                      <span className="tabular-nums">{cellPct(d.avgScore)}</span>
                    </TD>
                    <TD>
                      <span className="tabular-nums">{cellPct(d.publicationRate)}</span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </CardBody>
      </Card>

    </div>
  );
}
