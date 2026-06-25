import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { getFacultyTrends, getFacultyTagTrends } from "@/lib/analytics/getAnalytics";
import { computeSlope, TREND_SLOPE_THRESHOLD } from "@/lib/analytics/computeSlope";
import type { TagTrendResult } from "@/lib/analytics/types";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/EmptyState";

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

function cellPct(v: number | null): string {
  if (v === null) return "—";
  if (v === 0)    return "0%";
  return `${v.toFixed(1)}%`;
}

// ── Tag trend table helpers ────────────────────────────────────────────────────

type TagTableRow = {
  label: string;
  cells: Array<{ yearLabel: string; accuracy: number | null; smallSample: boolean }>;
  delta: number | null;
};

function buildTagTable(tagResult: TagTrendResult): {
  yearLabels: string[];
  rows:       TagTableRow[];
} {
  const years      = tagResult.years;
  const yearLabels = years.map((y) => y.yearLabel);

  const allLabels = [
    ...new Set(years.flatMap((y) => y.entries.map((e) => e.label))),
  ].sort();

  const yearLookup = new Map(
    years.map((y) => [y.yearLabel, new Map(y.entries.map((e) => [e.label, e]))]),
  );

  const rows: TagTableRow[] = allLabels.map((label) => {
    const cells = yearLabels.map((yl) => {
      const entry = yearLookup.get(yl)?.get(label);
      return {
        yearLabel:   yl,
        accuracy:    entry?.accuracy    ?? null,
        smallSample: entry?.smallSample ?? false,
      };
    });

    const nonNull = cells.filter((c) => c.accuracy !== null);
    const delta =
      nonNull.length >= 2
        ? (nonNull[nonNull.length - 1].accuracy! - nonNull[nonNull.length - 2].accuracy!) * 100
        : null;

    return { label, cells, delta };
  });

  // Sort by most recent year accuracy ascending (worst first), nulls last
  const lastYl = yearLabels[yearLabels.length - 1];
  rows.sort((a, b) => {
    const aAcc = a.cells.find((c) => c.yearLabel === lastYl)?.accuracy ?? null;
    const bAcc = b.cells.find((c) => c.yearLabel === lastYl)?.accuracy ?? null;
    if (aAcc === null && bAcc === null) return a.label.localeCompare(b.label);
    if (aAcc === null) return 1;
    if (bAcc === null) return -1;
    return aAcc - bAcc;
  });

  return { yearLabels, rows };
}

function accColor(acc: number): string {
  if (acc < 0.6)  return "text-red-600 dark:text-red-400";
  if (acc < 0.75) return "text-amber-600 dark:text-amber-400";
  return "text-green-600 dark:text-green-400";
}

function DimensionTable({ title, tagResult }: { title: string; tagResult: TagTrendResult }) {
  const { yearLabels, rows } = buildTagTable(tagResult);
  const showChange = yearLabels.length >= 2;

  return (
    <Card>
      <CardHeader>
        <h2 className="card-title">{title} — Year-over-Year</h2>
      </CardHeader>
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>{title}</TH>
                {yearLabels.map((yl) => <TH key={yl}>{yl}</TH>)}
                {showChange && <TH>Change</TH>}
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.label}>
                  <TD>
                    <span className="font-medium text-slate-800 dark:text-zinc-100">{row.label}</span>
                  </TD>
                  {row.cells.map((cell) => (
                    <TD key={cell.yearLabel}>
                      {cell.accuracy === null ? (
                        <span className="text-slate-400 tabular-nums">—</span>
                      ) : (
                        <span className={`tabular-nums font-semibold ${accColor(cell.accuracy)}`}>
                          {cell.smallSample && <span className="text-slate-400 text-xs mr-0.5">~</span>}
                          {Math.round(cell.accuracy * 100)}%
                        </span>
                      )}
                    </TD>
                  ))}
                  {showChange && (
                    <TD>
                      {row.delta === null ? (
                        <span className="text-slate-400 tabular-nums">—</span>
                      ) : (
                        <span className={`tabular-nums font-semibold ${
                          row.delta > 2  ? "text-green-600 dark:text-green-400" :
                          row.delta < -2 ? "text-red-600 dark:text-red-400"    :
                          "text-slate-500 dark:text-zinc-400"
                        }`}>
                          {row.delta > 0 ? "↑ +" : row.delta < 0 ? "↓ " : "→ "}
                          {row.delta.toFixed(1)}pp
                        </span>
                      )}
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </CardBody>
    </Card>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function FacultyTrendsPage() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const [{ dataPoints, yearsWithData }, tagTrends] = await Promise.all([
    getFacultyTrends(user.facultyId),
    getFacultyTagTrends(user.facultyId),
  ]);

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
              message="Trends will appear once students complete exams across multiple academic years."
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  const reversedPoints = [...dataPoints].reverse();
  const currentPoint   = reversedPoints.find((d) => d.activeExamCount > 0);
  if (!currentPoint) redirect("/faculty");

  const passRateDir = trendDir(dataPoints.map((d) => d.passRate));
  const avgScoreDir = trendDir(dataPoints.map((d) => d.avgScore));
  const pubRateDir  = trendDir(dataPoints.map((d) => d.publicationRate));

  const hasTagTrends =
    tagTrends.topicTrend      !== null ||
    tagTrends.difficultyTrend !== null ||
    tagTrends.cognitiveTrend  !== null;

  return (
    <div className="space-y-6">
      <h1 className="page-title">Trends</h1>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardBody>
            <p className="caption-text mb-1">Pass Rate</p>
            <p className="metric-value tabular-nums">
              {cellPct(currentPoint.passRate)}
              <TrendArrow dir={passRateDir} />
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · passing</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <p className="caption-text mb-1">Avg Score</p>
            <p className="metric-value tabular-nums">
              {cellPct(currentPoint.avgScore)}
              <TrendArrow dir={avgScoreDir} />
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · average</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <p className="caption-text mb-1">Publication Rate</p>
            <p className="metric-value tabular-nums">
              {cellPct(currentPoint.publicationRate)}
              <TrendArrow dir={pubRateDir} />
            </p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · published</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <p className="caption-text mb-1">Exams Delivered</p>
            <p className="metric-value tabular-nums">{currentPoint.activeExamCount}</p>
            <p className="caption-text mt-1">{currentPoint.yearLabel} · total</p>
          </CardBody>
        </Card>
      </div>

      {/* Year-over-year history table */}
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
                {reversedPoints.map((d) => (
                  <TR key={d.yearLabel}>
                    <TD>
                      <span className="font-medium text-slate-800 dark:text-zinc-100">
                        {d.yearLabel}
                      </span>
                    </TD>
                    <TD><span className="tabular-nums">{d.examVolume}</span></TD>
                    <TD><span className="tabular-nums">{d.activeExamCount}</span></TD>
                    <TD><span className="tabular-nums">{cellPct(d.passRate)}</span></TD>
                    <TD><span className="tabular-nums">{cellPct(d.avgScore)}</span></TD>
                    <TD><span className="tabular-nums">{cellPct(d.publicationRate)}</span></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </CardBody>
      </Card>

      {/* Tag Analysis section */}
      {hasTagTrends ? (
        <>
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-base font-semibold text-slate-800 dark:text-zinc-100">Tag Analysis</h2>
              <p className="text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                Mastery by tag across academic years · lowest first
              </p>
            </div>
            <a
              href="/api/faculty/exports/tag-analysis"
              download
              className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400 whitespace-nowrap"
            >
              Download CSV →
            </a>
          </div>
          {tagTrends.topicTrend      && <DimensionTable title="Topics"         tagResult={tagTrends.topicTrend}      />}
          {tagTrends.difficultyTrend && <DimensionTable title="Difficulty"      tagResult={tagTrends.difficultyTrend} />}
          {tagTrends.cognitiveTrend  && <DimensionTable title="Cognitive Level" tagResult={tagTrends.cognitiveTrend}  />}
        </>
      ) : (
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-2">
              No tag data yet. Tag questions with topics, difficulty, or Bloom&apos;s levels to see year-over-year tag analysis.
            </p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
